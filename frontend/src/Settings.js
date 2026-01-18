import React, { useState, useEffect } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { get, put } from 'aws-amplify/api';
import { Save, Trash2, Upload, Clock, AlertTriangle, Check, Globe } from 'lucide-react';

// US Time Zones
const US_TIMEZONES = [
  { value: 'America/New_York', label: 'Eastern Time (ET)', abbr: 'ET' },
  { value: 'America/Chicago', label: 'Central Time (CT)', abbr: 'CT' },
  { value: 'America/Denver', label: 'Mountain Time (MT)', abbr: 'MT' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)', abbr: 'PT' },
  { value: 'America/Anchorage', label: 'Alaska Time (AKT)', abbr: 'AKT' },
  { value: 'America/Honolulu', label: 'Hawaii Time (HT)', abbr: 'HT' },
];

const Settings = ({ schoolId, canViewAllSchools }) => {
  const [rosterCount, setRosterCount] = useState(0);
  const [status, setStatus] = useState("");

  // Attendance settings
  const [attendanceSettings, setAttendanceSettings] = useState({
    school_start_time: '08:00',
    tardy_threshold: '08:15',
    absent_threshold: '10:00',
    timezone: 'America/New_York'
  });
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState({ text: '', type: '' });

  useEffect(() => {
    // Check if a roster is already loaded
    const saved = localStorage.getItem('studentRoster');
    if (saved) {
      const parsed = JSON.parse(saved);
      setRosterCount(Object.keys(parsed).length);
    }
  }, []);

  useEffect(() => {
    // Load attendance settings when school changes (skip for 'all' schools view)
    if (schoolId && schoolId !== 'all') {
      loadAttendanceSettings();
    }
  }, [schoolId]);

  const getAuthHeaders = async () => {
    const session = await fetchAuthSession();
    const token = session.tokens?.idToken?.toString();
    return { Authorization: token };
  };

  const loadAttendanceSettings = async () => {
    try {
      const headers = await getAuthHeaders();
      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/admin/schools',
        options: { headers }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      const school = (data.schools || []).find(s => s.school_id === schoolId);
      if (school) {
        setAttendanceSettings({
          school_start_time: school.school_start_time || '08:00',
          tardy_threshold: school.tardy_threshold || '08:15',
          absent_threshold: school.absent_threshold || '10:00',
          timezone: school.timezone || 'America/New_York'
        });
      }
    } catch (e) {
      console.error('Failed to load attendance settings:', e);
    }
  };

  const saveAttendanceSettings = async () => {
    if (!schoolId) {
      setSettingsMessage({ text: 'No school selected', type: 'error' });
      return;
    }
    setSettingsLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = put({
        apiName: 'JoeyAPI',
        path: `/admin/schools/${schoolId}/settings`,
        options: {
          headers,
          body: attendanceSettings
        }
      });
      await restOperation.response;
      setSettingsMessage({ text: 'Attendance settings saved!', type: 'success' });
      setTimeout(() => setSettingsMessage({ text: '', type: '' }), 5000);
    } catch (e) {
      const errMsg = e.response?.body ? await e.response.body.json() : { error: e.message };
      setSettingsMessage({ text: errMsg.error || 'Failed to save settings', type: 'error' });
    }
    setSettingsLoading(false);
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();

    reader.onload = (e) => {
      const text = e.target.result;
      const lines = text.split('\n');
      const newRoster = {};
      let count = 0;

      // PARSE CSV: Assumes format "TagID,StudentName"
      lines.forEach(line => {
        const parts = line.split(',');
        if (parts.length >= 2) {
          const tagId = parts[0].trim();
          const name = parts[1].trim();
          if (tagId && name) {
            newRoster[tagId] = name;
            count++;
          }
        }
      });

      // SAVE TO BROWSER (Local Storage)
      localStorage.setItem('studentRoster', JSON.stringify(newRoster));
      setRosterCount(count);
      setStatus(`Success! Loaded ${count} students securely.`);
    };

    reader.readAsText(file);
  };

  const clearRoster = () => {
    if (window.confirm("Are you sure? This will remove all student names from this device.")) {
      localStorage.removeItem('studentRoster');
      setRosterCount(0);
      setStatus("Roster cleared.");
    }
  };

  return (
    <div style={styles.container}>
      <h2 style={styles.pageTitle}>Settings</h2>

      {/* Notice for superusers viewing all schools */}
      {schoolId === 'all' && (
        <div style={styles.infoCard}>
          <AlertTriangle size={20} style={{ color: '#d69e2e' }} />
          <span>Select a specific school from the dropdown above to configure attendance time settings.</span>
        </div>
      )}

      {/* Attendance Time Configuration */}
      {schoolId && schoolId !== 'all' && (
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <Clock size={24} style={{ color: '#667eea' }} />
            <div>
              <h3 style={styles.cardTitle}>Attendance Time Settings</h3>
              <p style={styles.cardSubtitle}>Configure when students are marked as present, tardy, or absent</p>
            </div>
          </div>

          {settingsMessage.text && (
            <div style={{
              ...styles.messageBanner,
              background: settingsMessage.type === 'error' ? '#fed7d7' : '#c6f6d5',
              color: settingsMessage.type === 'error' ? '#c53030' : '#276749'
            }}>
              {settingsMessage.type === 'error' ? <AlertTriangle size={18} /> : <Check size={18} />}
              {settingsMessage.text}
            </div>
          )}

          {/* Timezone Selector */}
          <div style={styles.timezoneSection}>
            <div style={styles.timezoneField}>
              <label style={styles.timeLabel}>
                <Globe size={16} style={{ marginRight: '8px', verticalAlign: 'middle' }} />
                School Time Zone
              </label>
              <select
                style={styles.timezoneSelect}
                value={attendanceSettings.timezone}
                onChange={(e) => setAttendanceSettings({
                  ...attendanceSettings,
                  timezone: e.target.value
                })}
              >
                {US_TIMEZONES.map(tz => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
              <span style={styles.timeHint}>
                All attendance times will be interpreted in this timezone
              </span>
            </div>
          </div>

          <div style={styles.timeGrid}>
            <div style={styles.timeField}>
              <label style={styles.timeLabel}>School Start Time</label>
              <input
                type="time"
                style={styles.timeInput}
                value={attendanceSettings.school_start_time}
                onChange={(e) => setAttendanceSettings({
                  ...attendanceSettings,
                  school_start_time: e.target.value
                })}
              />
              <span style={styles.timeHint}>
                Students checking in before this are marked Present
              </span>
            </div>

            <div style={styles.timeField}>
              <label style={styles.timeLabel}>Tardy Threshold</label>
              <input
                type="time"
                style={styles.timeInput}
                value={attendanceSettings.tardy_threshold}
                onChange={(e) => setAttendanceSettings({
                  ...attendanceSettings,
                  tardy_threshold: e.target.value
                })}
              />
              <span style={styles.timeHint}>
                Check-ins after this time are marked Tardy
              </span>
            </div>

            <div style={styles.timeField}>
              <label style={styles.timeLabel}>Absent Threshold</label>
              <input
                type="time"
                style={styles.timeInput}
                value={attendanceSettings.absent_threshold}
                onChange={(e) => setAttendanceSettings({
                  ...attendanceSettings,
                  absent_threshold: e.target.value
                })}
              />
              <span style={styles.timeHint}>
                No check-in by this time = Absent (for reports)
              </span>
            </div>
          </div>

          <div style={styles.timeExample}>
            <strong>Example:</strong> If start is 8:00, tardy at 8:15, absent at 10:00:
            <ul style={{ margin: '8px 0 0 20px', padding: 0 }}>
              <li>7:45 AM check-in = <span style={{ color: '#276749' }}>Present</span></li>
              <li>8:20 AM check-in = <span style={{ color: '#d69e2e' }}>Tardy</span></li>
              <li>No check-in by 10:00 = <span style={{ color: '#c53030' }}>Absent</span></li>
            </ul>
          </div>

          <div style={styles.buttonRow}>
            <button
              style={styles.saveBtn}
              onClick={saveAttendanceSettings}
              disabled={settingsLoading}
            >
              <Save size={18} />
              {settingsLoading ? 'Saving...' : 'Save Attendance Settings'}
            </button>
          </div>
        </div>
      )}

      {/* Local Roster Upload */}
      <div style={styles.card}>
        <div style={styles.cardHeader}>
          <Upload size={24} style={{ color: '#667eea' }} />
          <div>
            <h3 style={styles.cardTitle}>Secure Roster Import</h3>
            <p style={styles.cardSubtitle}>
              Upload your Tag-to-Student CSV. Data is processed locally and never sent to the cloud.
            </p>
          </div>
        </div>

        <div style={styles.uploadBox}>
          <Upload size={40} color="#2563eb" style={{marginBottom: '10px'}}/>
          <p><strong>Click to Upload CSV</strong></p>
          <p style={{fontSize: '12px', color: '#888'}}>Format: TagID, Student Name</p>
          <input
            type="file"
            accept=".csv"
            onChange={handleFileUpload}
            style={styles.fileInput}
          />
        </div>

        <div style={styles.stats}>
          <div style={{display: 'flex', alignItems: 'center', gap: '10px'}}>
            <Save size={18} color={rosterCount > 0 ? 'green' : '#ccc'} />
            <strong>Current Status:</strong>
            {rosterCount > 0 ? ` ${rosterCount} students loaded` : ' No roster found'}
          </div>

          {rosterCount > 0 && (
            <button onClick={clearRoster} style={styles.clearBtn}>
              <Trash2 size={16} /> Clear Data
            </button>
          )}
        </div>

        {status && <p style={styles.statusMsg}>{status}</p>}
      </div>
    </div>
  );
};

const styles = {
  container: {
    padding: '20px',
    maxWidth: '800px',
    margin: '0 auto'
  },
  infoCard: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    background: '#fefcbf',
    border: '1px solid #ecc94b',
    padding: '16px 20px',
    borderRadius: '12px',
    marginBottom: '24px',
    fontSize: '14px',
    color: '#744210'
  },
  pageTitle: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#1a202c',
    marginBottom: '24px'
  },
  card: {
    background: 'white',
    padding: '30px',
    borderRadius: '16px',
    boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
    marginBottom: '24px'
  },
  cardHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '16px',
    marginBottom: '24px'
  },
  cardTitle: {
    margin: 0,
    fontSize: '18px',
    fontWeight: '600',
    color: '#1a202c'
  },
  cardSubtitle: {
    margin: '4px 0 0 0',
    fontSize: '14px',
    color: '#718096'
  },
  messageBanner: {
    padding: '12px 16px',
    borderRadius: '8px',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    fontSize: '14px',
    fontWeight: '500',
    marginBottom: '20px'
  },
  timezoneSection: {
    marginBottom: '24px',
    paddingBottom: '20px',
    borderBottom: '1px solid #e2e8f0'
  },
  timezoneField: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    maxWidth: '350px'
  },
  timezoneSelect: {
    padding: '12px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    background: 'white',
    cursor: 'pointer'
  },
  timeGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '20px',
    marginBottom: '20px'
  },
  timeField: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px'
  },
  timeLabel: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#4a5568'
  },
  timeInput: {
    padding: '12px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '16px',
    fontFamily: 'monospace'
  },
  timeHint: {
    fontSize: '12px',
    color: '#a0aec0'
  },
  timeExample: {
    background: '#f7fafc',
    padding: '16px',
    borderRadius: '8px',
    fontSize: '14px',
    color: '#4a5568',
    marginBottom: '20px'
  },
  buttonRow: {
    display: 'flex',
    justifyContent: 'flex-end'
  },
  saveBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '12px 24px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '500'
  },
  uploadBox: {
    border: '2px dashed #cbd5e1',
    borderRadius: '12px',
    padding: '40px',
    textAlign: 'center',
    cursor: 'pointer',
    position: 'relative',
    background: '#f8fafc'
  },
  fileInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0,
    cursor: 'pointer'
  },
  stats: {
    marginTop: '20px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTop: '1px solid #eee',
    paddingTop: '20px'
  },
  clearBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: '#fee2e2',
    color: '#b91c1c',
    border: 'none',
    padding: '8px 16px',
    borderRadius: '6px',
    cursor: 'pointer'
  },
  statusMsg: {
    marginTop: '15px',
    padding: '10px',
    background: '#dcfce7',
    color: '#166534',
    borderRadius: '6px',
    textAlign: 'center'
  }
};

export default Settings;
