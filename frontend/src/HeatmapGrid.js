import React, { useEffect, useState, useRef } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { get } from 'aws-amplify/api';
import { CloudRain, Sun, Zap, Wind, AlertTriangle } from 'lucide-react';

const HeatmapGrid = () => {
  const [booths, setBooths] = useState([]);
  const [loading, setLoading] = useState(true);
  const canvasRef = useRef(null);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, []);

  // Redraw heatmap when booths change
  useEffect(() => {
    if (booths.length > 0 && canvasRef.current) {
      drawHeatmap();
    }
  }, [booths]);

  const fetchData = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) return;

      const restOperation = get({
        apiName: 'JoeyAPI', path: '/reports',
        options: { headers: { Authorization: token } }
      });

      const { body } = await restOperation.response;
      const response = await body.json();

      // Handle new FERPA-compliant API response format
      const rawData = response.events || response;

      const boothMap = {};
      rawData.forEach(item => {
        if (typeof item.timestamp === 'string' && item.timestamp.includes('-')) return;
        const id = item.booth_id || "Unknown";
        const timestamp = parseFloat(item.timestamp);
        if (!boothMap[id]) {
          boothMap[id] = { id, latestTime: 0, latestEmotion: "UNKNOWN" };
        }
        if (timestamp > boothMap[id].latestTime) {
          boothMap[id].latestTime = timestamp;
          boothMap[id].latestEmotion = item.emotion;
        }
      });

      const processedBooths = Object.values(boothMap).sort((a, b) => b.latestTime - a.latestTime);
      setBooths(processedBooths);
    } catch (e) {
      console.error("Heatmap Error:", e);
    } finally {
      setLoading(false);
    }
  };

  // Emotion to color mapping (RGB for canvas blending)
  const getEmotionColor = (emotion) => {
    const e = (emotion || "").toUpperCase();
    switch (e) {
      case 'HAPPY':   return { r: 0, g: 255, b: 100, hex: '#00ff64' };
      case 'CALM':    return { r: 138, g: 43, b: 226, hex: '#8a2be2' };
      case 'ANXIOUS': return { r: 255, g: 200, b: 0, hex: '#ffc800' };
      case 'ANGRY':   return { r: 255, g: 0, b: 50, hex: '#ff0032' };
      case 'SAD':     return { r: 0, g: 150, b: 255, hex: '#0096ff' };
      default:        return { r: 100, g: 100, b: 120, hex: '#646478' };
    }
  };

  const getEmotionIcon = (emotion) => {
    const e = (emotion || "").toUpperCase();
    switch (e) {
      case 'HAPPY':   return <Sun size={20} />;
      case 'CALM':    return <Wind size={20} />;
      case 'ANXIOUS': return <Zap size={20} />;
      case 'ANGRY':   return <AlertTriangle size={20} />;
      case 'SAD':     return <CloudRain size={20} />;
      default:        return <CloudRain size={20} />;
    }
  };

  // Draw weather-channel style heatmap on canvas
  const drawHeatmap = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    // Clear canvas
    ctx.fillStyle = '#0a0f1a';
    ctx.fillRect(0, 0, width, height);

    // Calculate grid positions for booths
    const cols = Math.ceil(Math.sqrt(booths.length));
    const rows = Math.ceil(booths.length / cols);
    const cellWidth = width / cols;
    const cellHeight = height / rows;

    // Create heatmap data points
    const points = booths.map((booth, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const color = getEmotionColor(booth.latestEmotion);
      return {
        x: (col + 0.5) * cellWidth,
        y: (row + 0.5) * cellHeight,
        color,
        booth
      };
    });

    // Draw multiple layers for depth effect
    // Layer 1: Large soft gradients (far background)
    points.forEach(point => {
      const gradient = ctx.createRadialGradient(
        point.x, point.y, 0,
        point.x, point.y, cellWidth * 1.5
      );
      gradient.addColorStop(0, `rgba(${point.color.r}, ${point.color.g}, ${point.color.b}, 0.4)`);
      gradient.addColorStop(0.5, `rgba(${point.color.r}, ${point.color.g}, ${point.color.b}, 0.15)`);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    });

    // Layer 2: Medium gradients (mid layer)
    points.forEach(point => {
      const gradient = ctx.createRadialGradient(
        point.x, point.y, 0,
        point.x, point.y, cellWidth * 0.9
      );
      gradient.addColorStop(0, `rgba(${point.color.r}, ${point.color.g}, ${point.color.b}, 0.6)`);
      gradient.addColorStop(0.4, `rgba(${point.color.r}, ${point.color.g}, ${point.color.b}, 0.3)`);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    });

    // Layer 3: Intense core (foreground)
    points.forEach(point => {
      const gradient = ctx.createRadialGradient(
        point.x, point.y, 0,
        point.x, point.y, cellWidth * 0.4
      );
      gradient.addColorStop(0, `rgba(${point.color.r}, ${point.color.g}, ${point.color.b}, 0.9)`);
      gradient.addColorStop(0.5, `rgba(${point.color.r}, ${point.color.g}, ${point.color.b}, 0.5)`);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);
    });

    // Add scan lines effect for that weather radar look
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let y = 0; y < height; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  };

  // Calculate grid positions for overlay labels
  const getBoothPositions = () => {
    const cols = Math.ceil(Math.sqrt(booths.length));
    const rows = Math.ceil(booths.length / cols);

    return booths.map((booth, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      return {
        booth,
        left: `${((col + 0.5) / cols) * 100}%`,
        top: `${((row + 0.5) / rows) * 100}%`
      };
    });
  };

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.radar}></div>
        <h3 style={styles.loadingText}>SCANNING ATMOSPHERE...</h3>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.liveIndicator}>
            <span style={styles.liveDot}></span>
            LIVE
          </div>
          <h2 style={styles.title}>SCHOOL CLIMATE RADAR</h2>
        </div>
        <div style={styles.legend}>
          <div style={styles.legendItem}><span style={{...styles.legendDot, background: '#00ff64'}}></span>Sunny</div>
          <div style={styles.legendItem}><span style={{...styles.legendDot, background: '#8a2be2'}}></span>Calm</div>
          <div style={styles.legendItem}><span style={{...styles.legendDot, background: '#ffc800'}}></span>Stormy</div>
          <div style={styles.legendItem}><span style={{...styles.legendDot, background: '#0096ff'}}></span>Rainy</div>
          <div style={styles.legendItem}><span style={{...styles.legendDot, background: '#ff0032'}}></span>Severe</div>
        </div>
      </div>

      {/* Heatmap Container */}
      <div style={styles.mapContainer}>
        {/* Canvas Heatmap Background */}
        <canvas
          ref={canvasRef}
          width={800}
          height={500}
          style={styles.canvas}
        />

        {/* Kiosk Labels Overlay */}
        <div style={styles.labelsOverlay}>
          {getBoothPositions().map(({ booth, left, top }) => {
            const color = getEmotionColor(booth.latestEmotion);
            return (
              <div
                key={booth.id}
                style={{
                  ...styles.kioskLabel,
                  left,
                  top,
                  borderColor: color.hex,
                  boxShadow: `0 0 20px ${color.hex}40, 0 0 40px ${color.hex}20`
                }}
              >
                <div style={{...styles.kioskIcon, color: color.hex}}>
                  {getEmotionIcon(booth.latestEmotion)}
                </div>
                <div style={styles.kioskInfo}>
                  <div style={styles.kioskName}>{booth.id}</div>
                  <div style={{...styles.kioskStatus, color: color.hex}}>
                    {booth.latestEmotion}
                  </div>
                  <div style={styles.kioskTime}>
                    {new Date(booth.latestTime * 1000).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Radar sweep animation overlay */}
        <div style={styles.radarSweep}></div>

        {/* Grid lines */}
        <div style={styles.gridOverlay}></div>
      </div>

      {/* Temperature-style scale bar */}
      <div style={styles.scaleBar}>
        <div style={styles.scaleGradient}></div>
        <div style={styles.scaleLabels}>
          <span>SEVERE</span>
          <span>STORMY</span>
          <span>VARIABLE</span>
          <span>CALM</span>
          <span>SUNNY</span>
        </div>
      </div>
    </div>
  );
};

const styles = {
  container: {
    backgroundColor: '#0a0f1a',
    minHeight: '85vh',
    padding: '20px',
    borderRadius: '16px',
    color: 'white',
    fontFamily: '"Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  },

  loadingContainer: {
    backgroundColor: '#0a0f1a',
    minHeight: '85vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '16px',
  },
  radar: {
    width: '100px',
    height: '100px',
    border: '3px solid #00ff64',
    borderRadius: '50%',
    borderTopColor: 'transparent',
    animation: 'spin 1s linear infinite',
  },
  loadingText: {
    color: '#00ff64',
    marginTop: '20px',
    letterSpacing: '3px',
    fontSize: '14px',
  },

  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
    padding: '0 10px',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '15px',
  },
  liveIndicator: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    background: 'rgba(255, 0, 50, 0.2)',
    padding: '6px 12px',
    borderRadius: '4px',
    fontSize: '12px',
    fontWeight: 'bold',
    color: '#ff0032',
    border: '1px solid #ff0032',
  },
  liveDot: {
    width: '8px',
    height: '8px',
    background: '#ff0032',
    borderRadius: '50%',
    animation: 'pulse 1.5s ease-in-out infinite',
  },
  title: {
    margin: 0,
    letterSpacing: '3px',
    fontSize: '22px',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  legend: {
    display: 'flex',
    gap: '20px',
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: '1px',
  },
  legendDot: {
    width: '12px',
    height: '12px',
    borderRadius: '50%',
  },

  mapContainer: {
    position: 'relative',
    width: '100%',
    height: '500px',
    borderRadius: '12px',
    overflow: 'hidden',
    border: '1px solid rgba(255,255,255,0.1)',
    background: '#0a0f1a',
  },
  canvas: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  labelsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  },
  kioskLabel: {
    position: 'absolute',
    transform: 'translate(-50%, -50%)',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    background: 'rgba(0, 0, 0, 0.7)',
    backdropFilter: 'blur(10px)',
    padding: '10px 14px',
    borderRadius: '8px',
    border: '1px solid',
    pointerEvents: 'auto',
    cursor: 'pointer',
    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
  },
  kioskIcon: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kioskInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  kioskName: {
    fontSize: '13px',
    fontWeight: 'bold',
    textTransform: 'uppercase',
    letterSpacing: '1px',
  },
  kioskStatus: {
    fontSize: '11px',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  kioskTime: {
    fontSize: '10px',
    color: 'rgba(255,255,255,0.5)',
  },

  radarSweep: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: '150%',
    height: '150%',
    transform: 'translate(-50%, -50%)',
    background: 'conic-gradient(from 0deg, transparent 0deg, rgba(0, 255, 100, 0.1) 30deg, transparent 60deg)',
    animation: 'sweep 4s linear infinite',
    pointerEvents: 'none',
  },
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    backgroundImage: `
      linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)
    `,
    backgroundSize: '50px 50px',
    pointerEvents: 'none',
  },

  scaleBar: {
    marginTop: '20px',
    padding: '0 10px',
  },
  scaleGradient: {
    height: '12px',
    borderRadius: '6px',
    background: 'linear-gradient(to right, #ff0032, #ffc800, #8a2be2, #0096ff, #00ff64)',
  },
  scaleLabels: {
    display: 'flex',
    justifyContent: 'space-between',
    marginTop: '8px',
    fontSize: '10px',
    fontWeight: '600',
    letterSpacing: '1px',
    color: 'rgba(255,255,255,0.6)',
  },
};

// Add keyframe animations via style tag
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.3; }
  }
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @keyframes sweep {
    from { transform: translate(-50%, -50%) rotate(0deg); }
    to { transform: translate(-50%, -50%) rotate(360deg); }
  }
`;
document.head.appendChild(styleSheet);

export default HeatmapGrid;
