import React, { useState, useEffect } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { get, put } from 'aws-amplify/api';
import { ClipboardCheck, Calendar, Users, Clock, Check, X, AlertCircle, Download, RefreshCw } from 'lucide-react';

function Attendance({ schoolId, boothId, isTeacher, canViewAllSchools }) {
  const [attendance, setAttendance] = useState([]);
  const [booths, setBooths] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedBooth, setSelectedBooth] = useState(boothId || '');
  const [summary, setSummary] = useState({ present: 0, tardy: 0, absent: 0, excused: 0, total: 0 });
  const [message, setMessage] = useState({ text: '', type: '' });
  const [updating, setUpdating] = useState(null);

  // Fetch booths list on mount
  useEffect(() => {
    if (!isTeacher) {
      fetchBooths();
    }
  }, [schoolId, isTeacher]);

  // Fetch attendance when date or booth changes
  useEffect(() => {
    fetchAttendance();
  }, [selectedDate, selectedBooth, schoolId]);

  const fetchBooths = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) return;

      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/booths',
        options: {
          headers: { Authorization: token },
          queryParams: schoolId && schoolId !== 'all' ? { school_id: schoolId } : {}
        }
      });

      const { body } = await restOperation.response;
      const data = await body.json();
      setBooths(data.booths || []);
    } catch (e) {
      console.error('Error fetching booths:', e);
    }
  };

  const fetchAttendance = async () => {
    try {
      setLoading(true);
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) return;

      const queryParams = { date: selectedDate };
      if (selectedBooth) queryParams.booth_id = selectedBooth;
      if (schoolId && schoolId !== 'all') queryParams.school_id = schoolId;

      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/attendance',
        options: {
          headers: { Authorization: token },
          queryParams
        }
      });

      const { body } = await restOperation.response;
      const data = await body.json();
      setAttendance(data.attendance || []);
      setSummary(data.summary || { present: 0, tardy: 0, absent: 0, excused: 0, total: 0 });
    } catch (e) {
      console.error('Error fetching attendance:', e);
      setMessage({ text: 'Failed to load attendance data', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const updateAttendance = async (attendanceId, newStatus, notes = '') => {
    try {
      setUpdating(attendanceId);
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) return;

      const restOperation = put({
        apiName: 'JoeyAPI',
        path: '/attendance',
        options: {
          headers: { Authorization: token },
          body: {
            attendance_id: attendanceId,
            status: newStatus,
            notes: notes
          }
        }
      });

      await restOperation.response;

      // Update local state
      setAttendance(prev => prev.map(record =>
        record.attendance_id === attendanceId
          ? { ...record, status: newStatus, notes }
          : record
      ));

      // Update summary
      setSummary(prev => {
        const oldRecord = attendance.find(r => r.attendance_id === attendanceId);
        if (!oldRecord) return prev;
        return {
          ...prev,
          [oldRecord.status]: Math.max(0, prev[oldRecord.status] - 1),
          [newStatus]: prev[newStatus] + 1
        };
      });

      setMessage({ text: 'Attendance updated', type: 'success' });
      setTimeout(() => setMessage({ text: '', type: '' }), 3000);
    } catch (e) {
      console.error('Error updating attendance:', e);
      setMessage({ text: 'Failed to update attendance', type: 'error' });
    } finally {
      setUpdating(null);
    }
  };

  const exportCSV = () => {
    const headers = ['Student Name', 'Check-in Time', 'Emotion', 'Status', 'Notes', 'Marked By'];
    const rows = attendance.map(record => [
      record.student_name,
      record.check_in_time || 'N/A',
      record.check_in_emotion || 'N/A',
      record.status,
      record.notes || '',
      record.marked_by || 'auto'
    ]);

    const csv = [headers, ...rows].map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${selectedDate}_${selectedBooth || 'all'}.csv`;
    a.click();
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'present': return { bg: '#c6f6d5', color: '#276749', border: '#9ae6b4' };
      case 'tardy': return { bg: '#fef3c7', color: '#92400e', border: '#fcd34d' };
      case 'absent': return { bg: '#fed7d7', color: '#c53030', border: '#fc8181' };
      case 'excused': return { bg: '#bee3f8', color: '#2b6cb0', border: '#90cdf4' };
      default: return { bg: '#e2e8f0', color: '#4a5568', border: '#cbd5e0' };
    }
  };

  const getEmotionIcon = (emotion) => {
    const emotions = {
      'HAPPY': '😊',
      'SAD': '😢',
      'ANGRY': '😠',
      'ANXIOUS': '😰',
      'CALM': '😌'
    };
    return emotions[emotion] || '❓';
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <ClipboardCheck size={28} style={{ color: '#38a169' }} />
          <div>
            <h1 style={styles.title}>Attendance</h1>
            <p style={styles.subtitle}>
              {isTeacher ? 'View and manage your classroom attendance' : 'View and manage school-wide attendance'}
            </p>
          </div>
        </div>
        <div style={styles.headerActions}>
          <button onClick={fetchAttendance} style={styles.refreshBtn}>
            <RefreshCw size={16} /> Refresh
          </button>
          <button onClick={exportCSV} style={styles.exportBtn}>
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {/* Message Banner */}
      {message.text && (
        <div style={{
          ...styles.messageBanner,
          background: message.type === 'error' ? '#fed7d7' : '#c6f6d5',
          color: message.type === 'error' ? '#c53030' : '#276749'
        }}>
          {message.type === 'error' ? <AlertCircle size={18} /> : <Check size={18} />}
          {message.text}
        </div>
      )}

      {/* Filters */}
      <div style={styles.filters}>
        <div style={styles.filterGroup}>
          <label style={styles.filterLabel}>
            <Calendar size={16} /> Date
          </label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            style={styles.dateInput}
          />
        </div>

        {!isTeacher && (
          <div style={styles.filterGroup}>
            <label style={styles.filterLabel}>
              <Users size={16} /> Classroom/Booth
            </label>
            <select
              value={selectedBooth}
              onChange={(e) => setSelectedBooth(e.target.value)}
              style={styles.select}
            >
              <option value="">All Booths</option>
              {booths.map(booth => (
                <option key={booth.booth_id} value={booth.booth_id}>
                  {booth.friendly_name || booth.location_name || booth.booth_id}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Summary Cards */}
      <div style={styles.summaryCards}>
        <div style={{ ...styles.summaryCard, borderColor: '#38a169' }}>
          <div style={{ ...styles.summaryNumber, color: '#38a169' }}>{summary.present}</div>
          <div style={styles.summaryLabel}>Present</div>
        </div>
        <div style={{ ...styles.summaryCard, borderColor: '#d69e2e' }}>
          <div style={{ ...styles.summaryNumber, color: '#d69e2e' }}>{summary.tardy}</div>
          <div style={styles.summaryLabel}>Tardy</div>
        </div>
        <div style={{ ...styles.summaryCard, borderColor: '#e53e3e' }}>
          <div style={{ ...styles.summaryNumber, color: '#e53e3e' }}>{summary.absent}</div>
          <div style={styles.summaryLabel}>Absent</div>
        </div>
        <div style={{ ...styles.summaryCard, borderColor: '#3182ce' }}>
          <div style={{ ...styles.summaryNumber, color: '#3182ce' }}>{summary.excused}</div>
          <div style={styles.summaryLabel}>Excused</div>
        </div>
      </div>

      {/* Attendance Table */}
      <div style={styles.tableContainer}>
        {loading ? (
          <div style={styles.loading}>Loading attendance data...</div>
        ) : attendance.length === 0 ? (
          <div style={styles.emptyState}>
            <ClipboardCheck size={48} style={{ color: '#cbd5e0', marginBottom: '16px' }} />
            <p>No attendance records for this date</p>
            <p style={{ fontSize: '13px', color: '#a0aec0' }}>
              Attendance is recorded when students check in at classroom booths
            </p>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Student</th>
                <th style={styles.th}>Check-in Time</th>
                <th style={styles.th}>Emotion</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Notes</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {attendance.map(record => {
                const statusColors = getStatusColor(record.status);
                return (
                  <tr key={record.attendance_id} style={styles.tableRow}>
                    <td style={styles.td}>
                      <div style={styles.studentCell}>
                        <div style={styles.avatar}>
                          {(record.student_name || 'U')[0].toUpperCase()}
                        </div>
                        <span>{record.student_name || 'Unknown'}</span>
                      </div>
                    </td>
                    <td style={styles.td}>
                      <div style={styles.timeCell}>
                        <Clock size={14} style={{ color: '#718096' }} />
                        {record.check_in_time || 'N/A'}
                      </div>
                    </td>
                    <td style={styles.td}>
                      <span style={styles.emotionBadge}>
                        {getEmotionIcon(record.check_in_emotion)} {record.check_in_emotion || 'N/A'}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <select
                        value={record.status}
                        onChange={(e) => updateAttendance(record.attendance_id, e.target.value, record.notes)}
                        disabled={updating === record.attendance_id}
                        style={{
                          ...styles.statusSelect,
                          background: statusColors.bg,
                          color: statusColors.color,
                          borderColor: statusColors.border
                        }}
                      >
                        <option value="present">Present</option>
                        <option value="tardy">Tardy</option>
                        <option value="absent">Absent</option>
                        <option value="excused">Excused</option>
                      </select>
                    </td>
                    <td style={styles.td}>
                      <input
                        type="text"
                        placeholder="Add notes..."
                        value={record.notes || ''}
                        onChange={(e) => {
                          setAttendance(prev => prev.map(r =>
                            r.attendance_id === record.attendance_id
                              ? { ...r, notes: e.target.value }
                              : r
                          ));
                        }}
                        onBlur={(e) => {
                          if (e.target.value !== (record.notes || '')) {
                            updateAttendance(record.attendance_id, record.status, e.target.value);
                          }
                        }}
                        style={styles.notesInput}
                      />
                    </td>
                    <td style={styles.td}>
                      <span style={styles.markedBy}>
                        {record.marked_by === 'auto' ? 'Auto' : record.marked_by?.split(':')[0] || 'Unknown'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* FERPA Notice */}
      <div style={styles.ferpaNotice}>
        Student attendance data is protected under FERPA. All access is logged for compliance auditing.
      </div>
    </div>
  );
}

const styles = {
  container: {
    maxWidth: '1400px',
    margin: '0 auto',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '24px',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
  },
  title: {
    margin: 0,
    fontSize: '24px',
    fontWeight: '700',
    color: '#1a202c',
  },
  subtitle: {
    margin: '4px 0 0 0',
    fontSize: '14px',
    color: '#718096',
  },
  headerActions: {
    display: 'flex',
    gap: '12px',
  },
  refreshBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '10px 18px',
    background: '#f7fafc',
    color: '#4a5568',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '500',
  },
  exportBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '10px 18px',
    background: 'linear-gradient(135deg, #38a169 0%, #2f855a 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '500',
  },
  messageBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 16px',
    borderRadius: '8px',
    marginBottom: '20px',
    fontSize: '14px',
    fontWeight: '500',
  },
  filters: {
    display: 'flex',
    gap: '20px',
    marginBottom: '24px',
    flexWrap: 'wrap',
  },
  filterGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  filterLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '13px',
    fontWeight: '600',
    color: '#4a5568',
  },
  dateInput: {
    padding: '10px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    minWidth: '180px',
  },
  select: {
    padding: '10px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    minWidth: '220px',
    background: 'white',
  },
  summaryCards: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '16px',
    marginBottom: '24px',
  },
  summaryCard: {
    background: 'white',
    borderRadius: '12px',
    padding: '20px',
    textAlign: 'center',
    borderLeft: '4px solid',
    boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
  },
  summaryNumber: {
    fontSize: '32px',
    fontWeight: '700',
  },
  summaryLabel: {
    fontSize: '13px',
    color: '#718096',
    marginTop: '4px',
  },
  tableContainer: {
    background: 'white',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
    overflow: 'hidden',
    marginBottom: '20px',
  },
  loading: {
    padding: '60px',
    textAlign: 'center',
    color: '#718096',
  },
  emptyState: {
    padding: '60px',
    textAlign: 'center',
    color: '#718096',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
  },
  th: {
    padding: '14px 16px',
    textAlign: 'left',
    fontSize: '12px',
    fontWeight: '600',
    color: '#4a5568',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    borderBottom: '1px solid #e2e8f0',
    background: '#f7fafc',
  },
  tableRow: {
    borderBottom: '1px solid #f1f5f9',
    transition: 'background 0.2s',
  },
  td: {
    padding: '14px 16px',
    fontSize: '14px',
    color: '#1a202c',
  },
  studentCell: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  avatar: {
    width: '36px',
    height: '36px',
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '600',
    fontSize: '14px',
  },
  timeCell: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  emotionBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    background: '#f7fafc',
    borderRadius: '12px',
    fontSize: '12px',
  },
  statusSelect: {
    padding: '6px 12px',
    border: '1px solid',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: '500',
    cursor: 'pointer',
  },
  notesInput: {
    padding: '6px 10px',
    border: '1px solid #e2e8f0',
    borderRadius: '6px',
    fontSize: '13px',
    width: '150px',
  },
  markedBy: {
    fontSize: '12px',
    color: '#718096',
    background: '#f7fafc',
    padding: '4px 8px',
    borderRadius: '4px',
  },
  ferpaNotice: {
    background: '#f0f9ff',
    border: '1px solid #bae6fd',
    color: '#0369a1',
    padding: '12px 16px',
    borderRadius: '8px',
    fontSize: '13px',
    textAlign: 'center',
  },
};

export default Attendance;
