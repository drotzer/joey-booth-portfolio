import React, { useEffect, useState } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { get } from 'aws-amplify/api';
import { ArrowUpDown, Download, User, MapPin } from 'lucide-react';

const LogTable = ({ schoolId }) => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortConfig, setSortConfig] = useState({ key: 'timestamp', direction: 'desc' });
  const [filter, setFilter] = useState('ALL');
  const [meta, setMeta] = useState({});

  useEffect(() => {
    fetchLogs();
  }, []);

  const fetchLogs = async () => {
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
      // API now returns { events: [...], school_id: '...', meta: {...} }
      const events = response.events || response; // Backward compatible
      setMeta(response.meta || {});

      // Clean and normalize data
      const cleanData = events
        .filter(item => !(typeof item.timestamp === 'string' && item.timestamp.includes('-')))
        .map(item => ({
          ...item,
          timestamp: parseFloat(item.timestamp),
          dateObj: new Date(parseFloat(item.timestamp) * 1000)
        }));

      setLogs(cleanData);
    } catch (e) {
      console.error("Log Fetch Error:", e);
    } finally {
      setLoading(false);
    }
  };

  // --- SORTING LOGIC ---
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const sortedLogs = [...logs].sort((a, b) => {
    if (a[sortConfig.key] < b[sortConfig.key]) return sortConfig.direction === 'asc' ? -1 : 1;
    if (a[sortConfig.key] > b[sortConfig.key]) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });

  // --- FILTERING LOGIC ---
  // Note: Server already filters by school_id (tenant isolation)
  // This is just for emotion filtering on the client
  const filteredLogs = sortedLogs.filter(log => {
    if (filter !== 'ALL' && log.emotion?.toUpperCase() !== filter) {
      return false;
    }
    return true;
  });

  // --- EXPORT TO CSV ---
  const handleExport = () => {
    const headers = ['Student Name', 'Grade', 'Booth', 'Date', 'Time', 'Emotion', 'Counselor'];
    const rows = filteredLogs.map(log => [
      log.student_name || 'Unknown',
      log.grade || '',
      log.booth_id || '',
      log.dateObj.toLocaleDateString(),
      log.dateObj.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}),
      log.emotion || '',
      log.counselor || ''
    ]);

    const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `emotion-logs-${schoolId}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  // --- COLORS ---
  const getBadgeStyle = (emotion) => {
    const e = (emotion || "").toUpperCase();
    switch (e) {
      case 'HAPPY': return { bg: '#d1fae5', color: '#065f46', border: '#10b981' };
      case 'CALM': return { bg: '#f3e8ff', color: '#6b21a8', border: '#a855f7' };
      case 'SAD': return { bg: '#cffafe', color: '#155e75', border: '#06b6d4' };
      case 'ANXIOUS': return { bg: '#fef9c3', color: '#854d0e', border: '#eab308' };
      case 'ANGRY': return { bg: '#fee2e2', color: '#991b1b', border: '#ef4444' };
      default: return { bg: '#f3f4f6', color: '#374151', border: '#9ca3af' };
    }
  };

  if (loading) return <div style={{padding: '40px', textAlign: 'center'}}>Loading history...</div>;

  return (
    <div style={styles.container}>

      {/* HEADER & CONTROLS */}
      <div style={styles.header}>
        <div>
          <h2 style={{margin: 0}}>Daily Incident Logs</h2>
          <p style={{margin: '5px 0 0', color: '#666', fontSize: '14px'}}>
            Showing {filteredLogs.length} records
            {meta.total_students && (
              <span> • {meta.total_students} students enrolled</span>
            )}
          </p>
        </div>

        <div style={{display: 'flex', gap: '10px'}}>
          <select
            style={styles.select}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="ALL">All Emotions</option>
            <option value="HAPPY">Happy</option>
            <option value="CALM">Calm</option>
            <option value="SAD">Sad</option>
            <option value="ANXIOUS">Anxious</option>
            <option value="ANGRY">Angry</option>
          </select>

          <button style={styles.exportBtn} onClick={handleExport}>
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {/* DATA TABLE */}
      <div style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.thRow}>
              <th style={styles.th} onClick={() => handleSort('student_name')}>
                <div style={styles.thContent}><User size={14}/> Student <ArrowUpDown size={14}/></div>
              </th>
              <th style={styles.th}>
                <div style={styles.thContent}><MapPin size={14}/> Location</div>
              </th>
              <th style={styles.th} onClick={() => handleSort('timestamp')}>
                <div style={styles.thContent}>Time <ArrowUpDown size={14}/></div>
              </th>
              <th style={styles.th}>Emotion</th>
              <th style={styles.th}>Counselor</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length === 0 ? (
                <tr>
                    <td colSpan="5" style={{padding: '30px', textAlign: 'center', color: '#888'}}>
                        No logs found. Emotion data will appear here when students check in.
                    </td>
                </tr>
            ) : (
                filteredLogs.map((log, index) => {
                const badge = getBadgeStyle(log.emotion);

                return (
                    <tr key={index} style={styles.tr}>
                    <td style={styles.td}>
                        <div style={styles.studentCell}>
                          <div style={styles.avatar}>
                            {(log.student_name || 'U')[0].toUpperCase()}
                          </div>
                          <div>
                            <div style={{fontWeight: '600'}}>
                              {log.student_name || 'Unknown Student'}
                            </div>
                            {log.grade && (
                              <div style={{fontSize:'12px', color:'#666'}}>
                                Grade {log.grade}
                              </div>
                            )}
                          </div>
                        </div>
                    </td>
                    <td style={styles.td}>
                        <div style={{fontSize: '13px', color: '#444'}}>
                          {log.booth_id || 'Unknown'}
                        </div>
                    </td>
                    <td style={styles.td}>
                        <div>{log.dateObj.toLocaleDateString()}</div>
                        <div style={{fontSize: '12px', color: '#888'}}>
                          {log.dateObj.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}
                        </div>
                    </td>
                    <td style={styles.td}>
                        <span style={{
                          ...styles.badge,
                          backgroundColor: badge.bg,
                          color: badge.color,
                          borderColor: badge.border
                        }}>
                          {log.emotion}
                        </span>
                    </td>
                    <td style={styles.td}>
                        <span style={{fontSize: '13px', color: '#555'}}>
                          {log.counselor || '—'}
                        </span>
                    </td>
                    </tr>
                );
                })
            )}
          </tbody>
        </table>
      </div>

      {/* FERPA Notice */}
      <div style={styles.ferpaNotice}>
        🔒 Student data is protected under FERPA. Access is logged for compliance auditing.
      </div>
    </div>
  );
};

const styles = {
  container: { padding: '0 20px 40px' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
  select: { padding: '8px 12px', borderRadius: '6px', border: '1px solid #ccc', cursor: 'pointer' },
  exportBtn: { display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px', background: '#2563eb', color: 'white', border: 'none', borderRadius: '6px', cursor: 'pointer' },
  tableWrapper: { background: 'white', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)', overflow: 'hidden' },
  table: { width: '100%', borderCollapse: 'collapse', textAlign: 'left' },
  thRow: { background: '#f9fafb', borderBottom: '1px solid #e5e7eb' },
  th: { padding: '12px 24px', fontSize: '12px', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', cursor: 'pointer', userSelect: 'none' },
  thContent: { display: 'flex', alignItems: 'center', gap: '8px' },
  tr: { borderBottom: '1px solid #e5e7eb' },
  td: { padding: '16px 24px', fontSize: '14px', color: '#111827' },
  badge: { padding: '4px 10px', borderRadius: '99px', fontSize: '12px', fontWeight: '600', border: '1px solid' },
  studentCell: { display: 'flex', alignItems: 'center', gap: '12px' },
  avatar: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 'bold',
    fontSize: '14px'
  },
  ferpaNotice: {
    marginTop: '20px',
    padding: '12px 16px',
    background: '#f0f9ff',
    border: '1px solid #bae6fd',
    borderRadius: '8px',
    fontSize: '13px',
    color: '#0369a1',
    textAlign: 'center'
  }
};

export default LogTable;
