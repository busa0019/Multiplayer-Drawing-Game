require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const socketio = require('socket.io');
const http = require('http');
const cors = require('cors');

const app = express();
app.use(cors());
const server = http.createServer(app);

// Connect to MongoDB
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/drawing-game';
mongoose.connect(MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true
})
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.error('❌ MongoDB connection error:', err));

// Word list
const WORDS = [
  'apple', 'banana', 'car', 'dog', 'elephant',
  'flower', 'house', 'tree', 'sun', 'moon',
  'book', 'computer', 'phone', 'river', 'mountain',
  'bicycle', 'guitar', 'pizza', 'coffee', 'clock'
];

// Game configuration
const MAX_ROUNDS = 5; // Configurable round limit

// Get allowed origins from environment
const allowedOrigins = process.env.CORS_ORIGIN 
  ? process.env.CORS_ORIGIN.split(',') 
  : ['http://localhost:3000'];

// Socket.io setup
const io = socketio(server, {
  cors: {
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ["GET", "POST"],
    credentials: true
  }
});

// Track rooms and players
const rooms = new Map();

// Handle connections
io.on('connection', (socket) => {
  console.log('New player connected:', socket.id);
  
  // Create game room
  socket.on('create_room', (username) => {
    const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
    socket.join(roomId);
    
    // Generate 3 word options
    const wordOptions = [];
    for (let i = 0; i < 3; i++) {
      wordOptions.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
    }
    
    // Initialize room
    rooms.set(roomId, {
      players: [{ id: socket.id, username, score: 0 }],
      drawer: socket.id,
      word: null, // Will be set when selected
      wordOptions,
      currentRound: 1,
      maxRounds: MAX_ROUNDS,
      timer: 0,
      timerInterval: null,
      gameState: 'lobby' // lobby, drawing, ended
    });
    
    console.log(`Room created: ${roomId} by ${username}. Drawer: ${socket.id}. Word options: ${wordOptions.join(', ')}`);
    
    // Send game state to all players in the room
    emitGameState(roomId);
    socket.emit('room_created', roomId);
  });
  
  // Handle player joining an existing room
  socket.on('join_room', ({ roomId, username }) => {
    if (!rooms.has(roomId)) {
      return socket.emit('error', 'Room does not exist');
    }
    
    const room = rooms.get(roomId);
    
    // Check if username is already taken in this room
    const usernameTaken = room.players.some(player => player.username === username);
    if (usernameTaken) {
      return socket.emit('error', 'Username is already taken in this room');
    }
    
    // Add new player
    room.players.push({ id: socket.id, username, score: 0 });
    socket.join(roomId);
    
    // Notify all players
    emitGameState(roomId);
    socket.emit('room_joined', roomId);
    console.log(`${username} joined room ${roomId}. Current drawer: ${room.drawer}`);
  });
  
  // Start the game
  socket.on('start_game', (roomId) => {
    const room = rooms.get(roomId);
    if (!room || room.gameState !== 'lobby') return;
    if (!room.word) return; // Can't start without word
    
    room.gameState = 'drawing';
    
    // Start timer (60 seconds)
    room.timer = 60;
    room.timerInterval = setInterval(() => {
      room.timer--;
      io.to(roomId).emit('timer_update', room.timer);
      
      if (room.timer <= 0) {
        clearInterval(room.timerInterval);
        endRound(roomId);
      }
    }, 1000);
    
    // Notify all players
    emitGameState(roomId);
    console.log(`Game started in ${roomId} by ${socket.id} with word: ${room.word}`);
  });
  
  // Handle drawing events
  socket.on('draw', (data) => {
    // Add default values for brush properties
    const drawingData = {
      ...data,
      opacity: data.opacity || 100,
      brushType: data.brushType || 'pencil'
    };
    
    // Broadcast to all other clients in the room
    socket.to(data.room).emit('drawing', drawingData);
  });
  
  // Handle canvas clear events
  socket.on('clear_canvas', (data) => {
    // Broadcast to all other clients in the room
    socket.to(data.room).emit('clear_canvas', data);
  });
  
  // Handle guess submission
  socket.on('submit_guess', ({ roomId, guess }) => {
    const room = rooms.get(roomId);
    if (!room || room.gameState !== 'drawing') return;
    
    // Find the player
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    
    // Check if the guess is correct
    if (guess.toLowerCase() === room.word.toLowerCase()) {
      // Store the correct word before ending the round
      const correctWord = room.word;
      
      // Award points
      player.score += 10;
      
      // End the round
      endRound(roomId);
      
      // Notify players
      io.to(roomId).emit('game_message', {
        type: 'success',
        text: `${player.username} guessed correctly! The word was: ${correctWord}`
      });
    } else {
      // Notify players of incorrect guess
      io.to(roomId).emit('game_message', {
        type: 'guess',
        text: `${player.username}: ${guess}`
      });
    }
  });
  
  // Handle word selection
  socket.on('select_word', ({ roomId, word }) => {
    const room = rooms.get(roomId);
    if (!room || room.gameState !== 'lobby') return;
    if (socket.id !== room.drawer) return; // Only drawer can select
    
    // Validate word is in options
    if (room.wordOptions.includes(word)) {
      room.word = word;
      console.log(`Drawer selected word: ${word} in room ${roomId}`);
      
      // Notify all players
      emitGameState(roomId);
      
      io.to(roomId).emit('game_message', {
        type: 'info',
        text: 'Drawer has selected a word!'
      });
    }
  });
  
  // Handle chat messages
  socket.on('send_chat', ({ roomId, message }) => {
    const room = rooms.get(roomId);
    if (!room) return;
    
    // Find the player
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;
    
    // Broadcast to all players
    io.to(roomId).emit('chat_message', {
      type: 'chat',
      text: message,
      username: player.username
    });
  });
  
  // Handle game restart
  socket.on('restart_game', (roomId) => {
    const room = rooms.get(roomId);
    if (!room) return;
    
    // Reset game state
    room.gameState = 'lobby';
    room.currentRound = 1;
    room.timer = 0;
    
    // Reset player scores
    room.players.forEach(player => {
      player.score = 0;
    });
    
    // Generate new word options
    room.wordOptions = [];
    for (let i = 0; i < 3; i++) {
      room.wordOptions.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
    }
    room.word = null;
    
    // Select new drawer (first player)
    room.drawer = room.players[0].id;
    
    // Clear any existing timer
    if (room.timerInterval) {
      clearInterval(room.timerInterval);
      room.timerInterval = null;
    }
    
    // Notify players
    emitGameState(roomId);
    
    console.log(`Game restarted in ${roomId}`);
  });
  
  // Handle disconnections
  socket.on('disconnect', () => {
    console.log('Player disconnected:', socket.id);
    
    // Remove player from all rooms
    rooms.forEach((room, roomId) => {
      const playerIndex = room.players.findIndex(player => player.id === socket.id);
      
      if (playerIndex !== -1) {
        // Remove player
        const [disconnectedPlayer] = room.players.splice(playerIndex, 1);
        console.log(`Removed ${disconnectedPlayer.username} from room ${roomId}`);
        
        // If drawer left, assign new drawer
        if (room.drawer === socket.id && room.players.length > 0) {
          room.drawer = room.players[0].id;
          io.to(roomId).emit('new_drawer', room.drawer);
          console.log(`New drawer in room ${roomId}: ${room.drawer}`);
        }
        
        // If room is empty, delete it
        if (room.players.length === 0) {
          if (room.timerInterval) clearInterval(room.timerInterval);
          rooms.delete(roomId);
          console.log(`Room ${roomId} deleted (empty)`);
        } else {
          // Update remaining players
          emitGameState(roomId);
        }
      }
    });
  });
  
  // Helper function to emit game state to all players in a room
  function emitGameState(roomId) {
    const room = rooms.get(roomId);
    if (!room) return;

    room.players.forEach(player => {
      io.to(player.id).emit('game_state', {
        players: room.players,
        drawer: room.drawer,
        word: player.id === room.drawer ? room.word : undefined,
        wordOptions: player.id === room.drawer ? room.wordOptions : undefined,
        gameState: room.gameState,
        timer: room.timer,
        round: room.currentRound,
        maxRounds: room.maxRounds
      });
    });
  }
  
  // End the round and start a new one
  function endRound(roomId) {
    const room = rooms.get(roomId);
    if (!room) return;
    
    // Clear existing timer
    if (room.timerInterval) clearInterval(room.timerInterval);
    
    // Check if game should end
    if (room.currentRound >= room.maxRounds) {
      room.gameState = 'ended';
      
      // Determine winner
      let winner = null;
      let maxScore = -1;
      let isTie = false;
      
      room.players.forEach(player => {
        if (player.score > maxScore) {
          maxScore = player.score;
          winner = player;
          isTie = false;
        } else if (player.score === maxScore) {
          isTie = true;
        }
      });
      
      // Notify players of game end
      io.to(roomId).emit('game_over', {
        players: room.players,
        winner: isTie ? null : winner,
        isTie
      });
      
      console.log(`Game ended in ${roomId}. Winner: ${winner ? winner.username : 'Tie'}`);
      return;
    }
    
    // Continue to next round
    const currentDrawerIndex = room.players.findIndex(p => p.id === room.drawer);
    const nextDrawerIndex = (currentDrawerIndex + 1) % room.players.length;
    room.drawer = room.players[nextDrawerIndex].id;
    
    // Generate new word options
    room.wordOptions = [];
    for (let i = 0; i < 3; i++) {
      room.wordOptions.push(WORDS[Math.floor(Math.random() * WORDS.length)]);
    }
    room.word = null;
    
    room.currentRound++;
    
    // Reset game state
    room.gameState = 'lobby';
    room.timer = 0;
    
    // Notify players
    emitGameState(roomId);
    
    io.to(roomId).emit('game_message', {
      type: 'info',
      text: `Round ended! ${room.players[nextDrawerIndex].username} will draw next`
    });
    
    console.log(`Round ended in ${roomId}. New drawer: ${room.drawer}. New words: ${room.wordOptions.join(', ')}`);
  }
});

// Start server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🌐 Allowed origins: ${allowedOrigins.join(', ')}`);
  console.log(`🔗 MongoDB connected to: ${MONGO_URI.split('@')[1]?.split('/')[0] || MONGO_URI}`);
});
