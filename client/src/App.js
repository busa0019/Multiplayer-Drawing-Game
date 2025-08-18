import React, { useState, useEffect, useRef } from 'react';
import { io } from 'socket.io-client';
import DrawingCanvas from './components/DrawingCanvas';
import { playSound, stopSound } from './utils/sound';

// Create a reference to the sounds object
const sounds = {
  correct: new Audio('/sounds/correct.mp3'),
  start: new Audio('/sounds/start.mp3'),
  timer: new Audio('/sounds/timer.mp3'),
  draw: new Audio('/sounds/draw.mp3'),
  brush: new Audio('/sounds/brush-change.mp3'),
  select: new Audio('/sounds/word-select.mp3')
};

function App() {
  const [socket, setSocket] = useState(null);
  const [roomId, setRoomId] = useState('');
  const [username, setUsername] = useState('');
  const [players, setPlayers] = useState([]);
  const [isDrawer, setIsDrawer] = useState(false);
  const [joinRoomId, setJoinRoomId] = useState('');
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [error, setError] = useState('');
  const [word, setWord] = useState('');
  const [wordOptions, setWordOptions] = useState([]);
  const [messages, setMessages] = useState([]);
  const [guess, setGuess] = useState('');
  const [chatMessage, setChatMessage] = useState('');
  const [gameState, setGameState] = useState('lobby');
  const [timer, setTimer] = useState(0);
  const [round, setRound] = useState(1);
  const [maxRounds, setMaxRounds] = useState(5);
  const [winner, setWinner] = useState(null);
  const [isTie, setIsTie] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [volume, setVolume] = useState(0.5);
  const socketRef = useRef(null);

  // Update volume for all sounds
  useEffect(() => {
    Object.values(sounds).forEach(sound => {
      if (sound) {
        sound.volume = volume;
      }
    });
  }, [volume]);

  useEffect(() => {
    // const newSocket = io('http://localhost:5000');
    const newSocket = io(process.env.REACT_APP_API_URL || 'http://localhost:5000');
    socketRef.current = newSocket;
    setSocket(newSocket);
    
    // Handle room created
    newSocket.on('room_created', (id) => {
      setRoomId(id);
    });
    
    // Handle game state updates
    newSocket.on('game_state', (data) => {
      console.log('Game state update:', data);
      setPlayers(data.players);
      setIsDrawer(data.drawer === newSocket.id);
      setWord(data.word || '');
      setWordOptions(data.wordOptions || []);
      setGameState(data.gameState);
      if (data.round) setRound(data.round);
      if (data.maxRounds) setMaxRounds(data.maxRounds);
    });
    
    // Handle timer updates
    newSocket.on('timer_update', (time) => {
      setTimer(time);
    });
    
    // Handle game messages
    newSocket.on('game_message', (message) => {
      setMessages(prev => [...prev, message]);
    });
    
    // Handle chat messages
    newSocket.on('chat_message', (message) => {
      setMessages(prev => [...prev, message]);
    });
    
    // Handle new drawer
    newSocket.on('new_drawer', (drawerId) => {
      setIsDrawer(drawerId === newSocket.id);
    });
    
    // Handle errors
    newSocket.on('error', (message) => {
      setError(message);
      setTimeout(() => setError(''), 3000);
    });
    
    // Handle successful room join
    newSocket.on('room_joined', (id) => {
      setRoomId(id);
    });
    
    // Handle game over
    newSocket.on('game_over', (data) => {
      setWinner(data.winner);
      setIsTie(data.isTie);
      setPlayers(data.players);
      setGameState('ended');
    });

    return () => newSocket.disconnect();
  }, []);

  // Sound effects triggers
  useEffect(() => {
    if (gameState === 'drawing') {
      if (soundEnabled) playSound('start');
    }
  }, [gameState, soundEnabled]);

  useEffect(() => {
    if (gameState === 'drawing') {
      if (timer <= 10 && timer > 0 && soundEnabled) {
        playSound('timer');
      } else {
        stopSound('timer');
      }
    }
    
    return () => stopSound('timer');
  }, [timer, gameState, soundEnabled]);

  useEffect(() => {
    const lastMessage = messages[messages.length - 1];
    if (lastMessage && lastMessage.type === 'success' && soundEnabled) {
      playSound('correct');
    }
  }, [messages, soundEnabled]);

  useEffect(() => {
    if (isDrawer && word && soundEnabled) {
      playSound('select');
    }
  }, [word, isDrawer, soundEnabled]);

  const createRoom = () => {
    if (!username.trim()) return;
    socket.emit('create_room', username);
  };

  const joinRoom = () => {
    if (!username.trim() || !joinRoomId.trim()) return;
    socket.emit('join_room', { roomId: joinRoomId, username });
  };

  const startGame = () => {
    console.log('Starting game for room:', roomId);
    socket.emit('start_game', roomId);
  };

  const selectWord = (word) => {
    socket.emit('select_word', { roomId, word });
  };

  const submitGuess = (e) => {
    e.preventDefault();
    if (!guess.trim()) return;
    socket.emit('submit_guess', { roomId, guess });
    setGuess('');
  };
  
  const sendChat = (e) => {
    e.preventDefault();
    if (!chatMessage.trim()) return;
    socket.emit('send_chat', { roomId, message: chatMessage });
    setChatMessage('');
  };
  
  const restartGame = () => {
    socket.emit('restart_game', roomId);
    setWinner(null);
    setIsTie(false);
    setMessages([]);
  };

  return (
    <div className="app">
      <div className="sound-controls">
        <button 
          className="sound-toggle"
          onClick={() => setSoundEnabled(!soundEnabled)}
        >
          {soundEnabled ? '🔊' : '🔇'}
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={volume}
          onChange={(e) => setVolume(parseFloat(e.target.value))}
          className="volume-slider"
        />
      </div>
      
      {!roomId ? (
        <div className="lobby">
          <h1>🎨 Multiplayer Drawing Game</h1>
          {error && <div className="error">{error}</div>}
          <input
            type="text"
            placeholder="Enter your name"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          
          <div className="actions">
            <button onClick={createRoom} className="primary-btn">
              Create Room
            </button>
            <div className="divider">or</div>
            
            {showJoinForm ? (
              <div className="join-form">
                <input
                  type="text"
                  placeholder="Enter Room ID"
                  value={joinRoomId}
                  onChange={(e) => setJoinRoomId(e.target.value)}
                  required
                />
                <div className="button-group">
                  <button onClick={joinRoom} className="primary-btn">
                    Join Room
                  </button>
                  <button className="cancel-btn" onClick={() => setShowJoinForm(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button onClick={() => setShowJoinForm(true)} className="secondary-btn">
                Join Existing Room
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="game-room">
          <div className="game-header">
            <h2>Room ID: {roomId}</h2>
            <div className="round-timer">
              {gameState === 'drawing' && (
                <div className="timer">Time: {timer}s</div>
              )}
              <div className="round">Round: {round}/{maxRounds}</div>
            </div>
          </div>
          
          {gameState === 'ended' ? (
            <div className="game-over">
              <h2>Game Over!</h2>
              
              {isTie ? (
                <div className="result tie">
                  <h3>It's a Tie!</h3>
                  <p>Multiple players have the same high score</p>
                </div>
              ) : (
                <div className="result winner">
                  <h3>🏆 Winner: {winner?.username} 🏆</h3>
                  <p>with {winner?.score} points!</p>
                </div>
              )}
              
              <div className="leaderboard">
                <h4>Final Scores</h4>
                <ul>
                  {players
                    .sort((a, b) => b.score - a.score)
                    .map((player, index) => (
                      <li 
                        key={player.id} 
                        className={player.id === winner?.id && !isTie ? 'highlight' : ''}
                      >
                        <span className="rank">{index + 1}.</span>
                        <span className="name">
                          {player.username} {player.id === socketRef.current?.id ? '(You)' : ''}
                        </span>
                        <span className="score">{player.score} points</span>
                      </li>
                    ))}
                </ul>
              </div>
              
              <div className="game-controls">
                <button onClick={restartGame} className="primary-btn">
                  Play Again
                </button>
              </div>
            </div>
          ) : gameState === 'lobby' ? (
            <div className="lobby-view">
              <div className="round-info">
                <h4>Round {round} of {maxRounds}</h4>
              </div>
              
              <div className="players-list">
                <h3>Players ({players.length})</h3>
                <ul>
                  {players.map(player => (
                    <li key={player.id}>
                      {player.username} {player.id === socketRef.current?.id ? '(You)' : ''}
                      {isDrawer && player.id === socketRef.current?.id && ' (Drawer)'}
                      <span className="score">{player.score} points</span>
                    </li>
                  ))}
                </ul>
              </div>
              
              {isDrawer && (
                <div className="word-selection">
                  <h4>Choose a word to draw:</h4>
                  
                  {word ? (
                    <div className="word-display">
                      <div className="word">{word}</div>
                      <p>Get ready to draw!</p>
                    </div>
                  ) : (
                    <div className="word-options">
                      {wordOptions.map((option, index) => (
                        <div 
                          key={index} 
                          className="word-option"
                          onClick={() => selectWord(option)}
                        >
                          {option}
                        </div>
                      ))}
                    </div>
                  )}
                  
                  <div className="game-controls">
                    <button 
                      onClick={startGame} 
                      className="start-btn"
                      disabled={!word || players.length < 2}
                    >
                      {players.length > 1 
                        ? "Start Drawing" 
                        : "Waiting for players..."}
                    </button>
                  </div>
                </div>
              )}
              
              {!isDrawer && players.length > 1 && (
                <div className="status-message">
                  <p>Waiting for the drawer to select a word and start the game...</p>
                </div>
              )}
            </div>
          ) : gameState === 'drawing' ? (
            <div className="game-play">
              <DrawingCanvas 
                socket={socketRef.current} 
                roomId={roomId} 
                isDrawer={isDrawer} 
                soundEnabled={soundEnabled}
              />
              
              <div className="game-sidebar">
                <div className="players-list">
                  <h3>Players</h3>
                  <ul>
                    {players.map(player => (
                      <li key={player.id}>
                        {player.username} {player.id === socketRef.current?.id ? '(You)' : ''}
                        <span className="score">{player.score} points</span>
                      </li>
                    ))}
                  </ul>
                </div>
                
                <div className="game-chat">
                  <div className="messages">
                    {messages.map((msg, index) => (
                      <div 
                        key={index} 
                        className={`message ${msg.type} ${msg.username && socketRef.current?.id === players.find(p => p.username === msg.username)?.id ? 'self' : ''}`}
                      >
                        {msg.type === 'chat' ? (
                          <><strong>{msg.username}:</strong> {msg.text}</>
                        ) : (
                          msg.text
                        )}
                      </div>
                    ))}
                  </div>
                  
                  {/* Chat form for all players */}
                  <form onSubmit={sendChat} className="chat-form">
                    <input
                      type="text"
                      placeholder="Type a message..."
                      value={chatMessage}
                      onChange={(e) => setChatMessage(e.target.value)}
                    />
                    <button type="submit">Send</button>
                  </form>
                  
                  {/* Guess form only for non-drawers */}
                  {!isDrawer && (
                    <form onSubmit={submitGuess} className="guess-form">
                      <input
                        type="text"
                        placeholder="Type your guess..."
                        value={guess}
                        onChange={(e) => setGuess(e.target.value)}
                      />
                      <button type="submit">Guess</button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export default App;