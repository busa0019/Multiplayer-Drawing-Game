import React, { useRef, useEffect, useState, useCallback } from 'react';
import { playSound } from '../utils/sound';

const DrawingCanvas = ({ socket, roomId, isDrawer, soundEnabled }) => {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState('#000000');
  const [brushSize, setBrushSize] = useState(10);
  const [brushType, setBrushType] = useState('pencil');
  const [brushOpacity, setBrushOpacity] = useState(100);
  const ctxRef = useRef(null);

  // Define updateBrushSettings with useCallback
  const updateBrushSettings = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = brushColor;
    
    // Set global alpha for opacity
    ctx.globalAlpha = brushOpacity / 100;
    
    // Reset composite operation
    ctx.globalCompositeOperation = 'source-over';
    
    // Handle special brush types
    if (brushType === 'eraser') {
      ctx.strokeStyle = '#FFFFFF'; // White for eraser
      ctx.globalCompositeOperation = 'destination-out';
    } else if (brushType === 'spray') {
      ctx.lineWidth = brushSize * 0.5;
    }
  }, [brushColor, brushSize, brushType, brushOpacity]);

  // Initialize canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    canvas.width = 800;
    canvas.height = 500;
    
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctxRef.current = ctx;
    
    // Set initial brush settings
    updateBrushSettings();
    
    // Handle incoming drawing data
    const handleDrawing = (data) => {
      if (data.room === roomId && !isDrawer) {
        drawLine(data.x, data.y, data.type, data);
      }
    };
    
    socket.on('drawing', handleDrawing);
    
    return () => {
      socket.off('drawing', handleDrawing);
    };
  }, [isDrawer, roomId, socket, updateBrushSettings]);

  // Update brush settings when properties change
  useEffect(() => {
    updateBrushSettings();
  }, [updateBrushSettings]);

  const startDrawing = (e) => {
    if (!isDrawer) return;
    
    const { offsetX, offsetY } = e.nativeEvent;
    setIsDrawing(true);
    
    // Start path
    ctxRef.current.beginPath();
    ctxRef.current.moveTo(offsetX, offsetY);
    
    // Emit to other players
    emitDrawingData(offsetX, offsetY, 'start');

    // Play sound
    if (soundEnabled) playSound('draw');
  };

  const draw = (e) => {
    if (!isDrawing || !isDrawer) return;
    
    const { offsetX, offsetY } = e.nativeEvent;
    const ctx = ctxRef.current;
    
    if (brushType === 'spray') {
      drawSpray(offsetX, offsetY);
    } else {
      ctx.lineTo(offsetX, offsetY);
      ctx.stroke();
    }
    
    // Emit to other players
    emitDrawingData(offsetX, offsetY, 'draw');
  };

  const drawSpray = (x, y) => {
    const ctx = ctxRef.current;
    const density = brushSize * 0.5;
    const radius = brushSize / 2;
    
    ctx.beginPath();
    
    for (let i = 0; i < density; i++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.random() * radius;
      const sprayX = x + Math.cos(angle) * distance;
      const sprayY = y + Math.sin(angle) * distance;
      
      ctx.moveTo(sprayX, sprayY);
      ctx.arc(sprayX, sprayY, brushSize * 0.1, 0, Math.PI * 2);
    }
    
    ctx.fill();
  };

  const endDrawing = () => {
    setIsDrawing(false);
  };

  const emitDrawingData = (x, y, type) => {
    socket.emit('draw', { 
      x, 
      y, 
      type,
      color: brushColor,
      size: brushSize,
      opacity: brushOpacity,
      brushType,
      room: roomId 
    });
  };

  const drawLine = (x, y, type, data) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // Save current settings
    const prevLineWidth = ctx.lineWidth;
    const prevStrokeStyle = ctx.strokeStyle;
    const prevGlobalAlpha = ctx.globalAlpha;
    const prevCompositeOperation = ctx.globalCompositeOperation;
    
    // Apply received settings
    ctx.lineWidth = data.size;
    ctx.strokeStyle = data.color;
    ctx.globalAlpha = data.opacity / 100;
    
    if (data.brushType === 'eraser') {
      ctx.strokeStyle = '#FFFFFF';
      ctx.globalCompositeOperation = 'destination-out';
    } else if (data.brushType === 'spray') {
      ctx.lineWidth = data.size * 0.5;
    }
    
    if (type === 'start') {
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (type === 'draw') {
      if (data.brushType === 'spray') {
        const density = data.size * 0.5;
        const radius = data.size / 2;
        
        ctx.beginPath();
        for (let i = 0; i < density; i++) {
          const angle = Math.random() * Math.PI * 2;
          const distance = Math.random() * radius;
          const sprayX = x + Math.cos(angle) * distance;
          const sprayY = y + Math.sin(angle) * distance;
          
          ctx.moveTo(sprayX, sprayY);
          ctx.arc(sprayX, sprayY, data.size * 0.1, 0, Math.PI * 2);
        }
        ctx.fill();
      } else {
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    
    // Restore previous settings
    ctx.lineWidth = prevLineWidth;
    ctx.strokeStyle = prevStrokeStyle;
    ctx.globalAlpha = prevGlobalAlpha;
    ctx.globalCompositeOperation = prevCompositeOperation;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Notify other players to clear canvas
    socket.emit('clear_canvas', { room: roomId });

    // Play sound
    if (soundEnabled) playSound('brush');
  };

  // Handle clear canvas event
  useEffect(() => {
    const handleClearCanvas = (data) => {
      if (data.room === roomId) {
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    
    socket.on('clear_canvas', handleClearCanvas);
    
    return () => {
      socket.off('clear_canvas', handleClearCanvas);
    };
  }, [roomId, socket]);

  const selectBrush = (type) => {
    setBrushType(type);
    if (soundEnabled) playSound('brush');
  };

  return (
    <div className="drawing-area">
      <canvas
        ref={canvasRef}
        onMouseDown={startDrawing}
        onMouseMove={draw}
        onMouseUp={endDrawing}
        onMouseLeave={endDrawing}
        style={{ 
          border: '1px solid #ccc', 
          background: '#fff', 
          cursor: isDrawer ? 'crosshair' : 'default' 
        }}
      />
      
      {isDrawer && (
        <div className="brush-controls">
          <div className="brush-types">
            {['pencil', 'marker', 'spray', 'eraser'].map(type => (
              <button
                key={type}
                className={`brush-type ${brushType === type ? 'active' : ''}`}
                onClick={() => selectBrush(type)}
                title={`${type.charAt(0).toUpperCase() + type.slice(1)} tool`}
              >
                <div className={`brush-icon ${type}`}></div>
              </button>
            ))}
          </div>
          
          <div className="brush-settings">
            <label>
              <span>Color:</span>
              <input 
                type="color" 
                value={brushColor} 
                onChange={(e) => setBrushColor(e.target.value)} 
              />
            </label>
            
            <label>
              <span>Size: {brushSize}px</span>
              <input 
                type="range" 
                min="1" 
                max="50" 
                value={brushSize} 
                onChange={(e) => setBrushSize(parseInt(e.target.value))} 
              />
            </label>
            
            <label>
              <span>Opacity: {brushOpacity}%</span>
              <input 
                type="range" 
                min="10" 
                max="100" 
                value={brushOpacity} 
                onChange={(e) => setBrushOpacity(parseInt(e.target.value))} 
              />
            </label>
            
            <button onClick={clearCanvas} className="clear-btn">
              Clear Canvas
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DrawingCanvas;