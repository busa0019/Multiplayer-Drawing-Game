import React, { useRef, useEffect, useState } from 'react';

const DrawingCanvas = ({ socket, roomId, isDrawer }) => {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState('#000000');
  const [brushSize, setBrushSize] = useState(5);

  // Initialize canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    // Set canvas size
    canvas.width = 800;
    canvas.height = 500;
    
    // Set default styles
    ctx.lineWidth = brushSize;
    ctx.lineCap = 'round';
    ctx.strokeStyle = brushColor;
    
    // Handle incoming drawing data
    socket.on('drawing', (data) => {
      if (data.room === roomId && !isDrawer) {
        drawLine(data.x, data.y, data.type, data.color, data.width);
      }
    });
    
    return () => {
      socket.off('drawing');
    };
  }, [isDrawer, roomId, socket]);

  const startDrawing = (e) => {
    if (!isDrawer) return;
    
    const { offsetX, offsetY } = e.nativeEvent;
    setIsDrawing(true);
    drawLine(offsetX, offsetY, 'start');
    
    // Emit to other players
    socket.emit('draw', { 
      x: offsetX, 
      y: offsetY, 
      type: 'start',
      color: brushColor,
      width: brushSize,
      room: roomId 
    });
  };

  const draw = (e) => {
    if (!isDrawing || !isDrawer) return;
    
    const { offsetX, offsetY } = e.nativeEvent;
    const ctx = canvasRef.current.getContext('2d');
    
    ctx.lineTo(offsetX, offsetY);
    ctx.stroke();
    
    // Emit to other players
    socket.emit('draw', { 
      x: offsetX, 
      y: offsetY, 
      type: 'draw',
      color: brushColor,
      width: brushSize,
      room: roomId 
    });
  };

  const endDrawing = () => {
    setIsDrawing(false);
  };

  const drawLine = (x, y, type, color = brushColor, width = brushSize) => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    
    if (type === 'start') {
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (type === 'draw') {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  return (
    <div className="drawing-area">
      <canvas
        ref={canvasRef}
        onMouseDown={startDrawing}
        onMouseMove={draw}
        onMouseUp={endDrawing}
        onMouseLeave={endDrawing}
        style={{ border: '1px solid #ccc', background: '#fff', cursor: 'crosshair' }}
      />
      
      {isDrawer && (
        <div className="brush-controls">
          <label>
            Brush Color:
            <input 
              type="color" 
              value={brushColor} 
              onChange={(e) => setBrushColor(e.target.value)} 
            />
          </label>
          <label>
            Brush Size:
            <input 
              type="range" 
              min="1" 
              max="20" 
              value={brushSize} 
              onChange={(e) => setBrushSize(e.target.value)} 
            />
          </label>
        </div>
      )}
    </div>
  );
};

export default DrawingCanvas;