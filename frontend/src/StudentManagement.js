import React, { useEffect, useState } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { get, post, del } from 'aws-amplify/api';
import { Plus, Edit2, Trash2, Search, Save, X, User, AlertCircle } from 'lucide-react';

const StudentManagement = ({ schoolId }) => {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState(null);
  const [formData, setFormData] = useState({
    nfc_uuid: '',
    student_name: '',
    grade: '',
    counselor: '',
    student_id: ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchStudents();
  }, [schoolId]);

  const fetchStudents = async () => {
    try {
      setLoading(true);
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) return;

      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/reports',
        options: { headers: { Authorization: token } }
      });

      const { body } = await restOperation.response;
      const response = await body.json();

      // Extract unique students from events or use roster data
      const studentMap = {};
      const events = response.events || response;

      events.forEach(event => {
        const nfc = event.nfc_uuid;
        if (nfc && !studentMap[nfc]) {
          studentMap[nfc] = {
            nfc_uuid: nfc,
            student_name: event.student_name || 'Unknown',
            grade: event.grade || '',
            counselor: event.counselor || '',
            school_id: event.school_id || schoolId
          };
        }
      });

      setStudents(Object.values(studentMap));
    } catch (e) {
      console.error('Error fetching students:', e);
      setError('Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveStudent = async () => {
    if (!formData.nfc_uuid || !formData.student_name) {
      setError('NFC UUID and Student Name are required');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();

      // Note: This would need a backend endpoint to save students
      // For now, we'll just update the local state as a demo
      // In production, you'd call: POST /students

      const newStudent = {
        ...formData,
        school_id: schoolId
      };

      if (editingStudent) {
        // Update existing
        setStudents(prev => prev.map(s =>
          s.nfc_uuid === editingStudent.nfc_uuid ? newStudent : s
        ));
      } else {
        // Add new
        setStudents(prev => [...prev, newStudent]);
      }

      setShowAddModal(false);
      setEditingStudent(null);
      resetForm();
    } catch (e) {
      setError('Failed to save student');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (nfc_uuid) => {
    if (!window.confirm('Are you sure you want to remove this student?')) return;

    try {
      // In production, you'd call: DELETE /students/{nfc_uuid}
      setStudents(prev => prev.filter(s => s.nfc_uuid !== nfc_uuid));
    } catch (e) {
      setError('Failed to delete student');
    }
  };

  const openEditModal = (student) => {
    setEditingStudent(student);
    setFormData(student);
    setShowAddModal(true);
  };

  const resetForm = () => {
    setFormData({
      nfc_uuid: '',
      student_name: '',
      grade: '',
      counselor: '',
      student_id: ''
    });
  };

  const filteredStudents = students.filter(s =>
    s.student_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.nfc_uuid?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.grade?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div style={styles.loadingContainer}>
        <div style={styles.spinner}></div>
        <p>Loading students...</p>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Student Management</h2>
          <p style={styles.subtitle}>
            {filteredStudents.length} students enrolled
            {schoolId && schoolId !== 'all' && ` at ${schoolId}`}
          </p>
        </div>

        <div style={styles.actions}>
          <div style={styles.searchBox}>
            <Search size={18} style={{ color: '#a0aec0' }} />
            <input
              type="text"
              placeholder="Search students..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={styles.searchInput}
            />
          </div>

          <button
            style={styles.addBtn}
            onClick={() => { resetForm(); setEditingStudent(null); setShowAddModal(true); }}
          >
            <Plus size={18} /> Add Student
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div style={styles.errorBanner}>
          <AlertCircle size={18} />
          {error}
          <button onClick={() => setError(null)} style={styles.errorClose}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Students Table */}
      <div style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.tableHeader}>
              <th style={styles.th}>Student</th>
              <th style={styles.th}>NFC ID</th>
              <th style={styles.th}>Grade</th>
              <th style={styles.th}>Counselor</th>
              <th style={styles.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredStudents.length === 0 ? (
              <tr>
                <td colSpan="5" style={styles.emptyState}>
                  <User size={48} style={{ color: '#cbd5e0', marginBottom: '16px' }} />
                  <p style={{ margin: 0, fontWeight: '600' }}>No students found</p>
                  <p style={{ margin: '8px 0 0', color: '#a0aec0' }}>
                    Add students to start tracking their wellbeing
                  </p>
                </td>
              </tr>
            ) : (
              filteredStudents.map((student) => (
                <tr key={student.nfc_uuid} style={styles.tableRow}>
                  <td style={styles.td}>
                    <div style={styles.studentCell}>
                      <div style={styles.avatar}>
                        {(student.student_name || 'U')[0].toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: '600' }}>{student.student_name}</div>
                        {student.student_id && (
                          <div style={{ fontSize: '12px', color: '#a0aec0' }}>
                            ID: {student.student_id}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td style={styles.td}>
                    <code style={styles.nfcCode}>{student.nfc_uuid}</code>
                  </td>
                  <td style={styles.td}>{student.grade || '—'}</td>
                  <td style={styles.td}>{student.counselor || '—'}</td>
                  <td style={styles.td}>
                    <div style={styles.actionBtns}>
                      <button
                        style={styles.editBtn}
                        onClick={() => openEditModal(student)}
                        title="Edit student"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        style={styles.deleteBtn}
                        onClick={() => handleDeleteStudent(student.nfc_uuid)}
                        title="Remove student"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Modal */}
      {showAddModal && (
        <div style={styles.modalOverlay} onClick={() => setShowAddModal(false)}>
          <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>
                {editingStudent ? 'Edit Student' : 'Add New Student'}
              </h3>
              <button style={styles.closeBtn} onClick={() => setShowAddModal(false)}>
                <X size={20} />
              </button>
            </div>

            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label style={styles.label}>NFC Card UUID *</label>
                <input
                  type="text"
                  value={formData.nfc_uuid}
                  onChange={(e) => setFormData({ ...formData, nfc_uuid: e.target.value })}
                  placeholder="e.g., NFC-001-ABC"
                  style={styles.input}
                  disabled={!!editingStudent}
                />
                <small style={styles.hint}>The unique ID from the student's NFC card</small>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Student Name *</label>
                <input
                  type="text"
                  value={formData.student_name}
                  onChange={(e) => setFormData({ ...formData, student_name: e.target.value })}
                  placeholder="e.g., John Smith"
                  style={styles.input}
                />
              </div>

              <div style={styles.formRow}>
                <div style={styles.formGroup}>
                  <label style={styles.label}>Grade</label>
                  <select
                    value={formData.grade}
                    onChange={(e) => setFormData({ ...formData, grade: e.target.value })}
                    style={styles.input}
                  >
                    <option value="">Select grade</option>
                    <option value="K">Kindergarten</option>
                    <option value="1">1st Grade</option>
                    <option value="2">2nd Grade</option>
                    <option value="3">3rd Grade</option>
                    <option value="4">4th Grade</option>
                    <option value="5">5th Grade</option>
                    <option value="6">6th Grade</option>
                    <option value="7">7th Grade</option>
                    <option value="8">8th Grade</option>
                    <option value="9">9th Grade</option>
                    <option value="10">10th Grade</option>
                    <option value="11">11th Grade</option>
                    <option value="12">12th Grade</option>
                  </select>
                </div>

                <div style={styles.formGroup}>
                  <label style={styles.label}>Student ID</label>
                  <input
                    type="text"
                    value={formData.student_id}
                    onChange={(e) => setFormData({ ...formData, student_id: e.target.value })}
                    placeholder="e.g., 12345"
                    style={styles.input}
                  />
                </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Assigned Counselor</label>
                <input
                  type="text"
                  value={formData.counselor}
                  onChange={(e) => setFormData({ ...formData, counselor: e.target.value })}
                  placeholder="e.g., Mrs. Johnson"
                  style={styles.input}
                />
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button style={styles.cancelBtn} onClick={() => setShowAddModal(false)}>
                Cancel
              </button>
              <button
                style={styles.saveBtn}
                onClick={handleSaveStudent}
                disabled={saving}
              >
                <Save size={16} />
                {saving ? 'Saving...' : (editingStudent ? 'Update Student' : 'Add Student')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FERPA Notice */}
      <div style={styles.ferpaNotice}>
        Student data is protected under FERPA. All access is logged for compliance auditing.
      </div>
    </div>
  );
};

const styles = {
  container: {
    maxWidth: '1200px',
    margin: '0 auto',
  },
  loadingContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '60px',
    color: '#718096',
  },
  spinner: {
    width: '40px',
    height: '40px',
    border: '3px solid #e2e8f0',
    borderTopColor: '#667eea',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '24px',
  },
  title: {
    margin: 0,
    fontSize: '24px',
    fontWeight: '700',
    color: '#1a202c',
  },
  subtitle: {
    margin: '4px 0 0',
    color: '#718096',
    fontSize: '14px',
  },
  actions: {
    display: 'flex',
    gap: '12px',
  },
  searchBox: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'white',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    padding: '8px 14px',
  },
  searchInput: {
    border: 'none',
    outline: 'none',
    fontSize: '14px',
    width: '200px',
  },
  addBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    padding: '10px 20px',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  errorBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    background: '#fed7d7',
    color: '#c53030',
    padding: '12px 16px',
    borderRadius: '8px',
    marginBottom: '16px',
    fontSize: '14px',
  },
  errorClose: {
    marginLeft: 'auto',
    background: 'none',
    border: 'none',
    color: '#c53030',
    cursor: 'pointer',
  },
  tableContainer: {
    background: 'white',
    borderRadius: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    overflow: 'hidden',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
  },
  tableHeader: {
    background: '#f7fafc',
    borderBottom: '1px solid #e2e8f0',
  },
  th: {
    padding: '14px 20px',
    textAlign: 'left',
    fontSize: '12px',
    fontWeight: '600',
    color: '#718096',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  tableRow: {
    borderBottom: '1px solid #f1f5f9',
    transition: 'background 0.2s',
  },
  td: {
    padding: '16px 20px',
    fontSize: '14px',
    color: '#2d3748',
  },
  studentCell: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  avatar: {
    width: '40px',
    height: '40px',
    borderRadius: '10px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: 'bold',
    fontSize: '16px',
  },
  nfcCode: {
    background: '#f1f5f9',
    padding: '4px 8px',
    borderRadius: '4px',
    fontSize: '12px',
    fontFamily: 'monospace',
    color: '#4a5568',
  },
  actionBtns: {
    display: 'flex',
    gap: '8px',
  },
  editBtn: {
    background: '#ebf8ff',
    color: '#3182ce',
    border: '1px solid #90cdf4',
    borderRadius: '6px',
    padding: '6px 10px',
    cursor: 'pointer',
  },
  deleteBtn: {
    background: '#fff5f5',
    color: '#c53030',
    border: '1px solid #feb2b2',
    borderRadius: '6px',
    padding: '6px 10px',
    cursor: 'pointer',
  },
  emptyState: {
    padding: '60px 20px',
    textAlign: 'center',
    color: '#718096',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    background: 'white',
    borderRadius: '16px',
    width: '500px',
    maxWidth: '90%',
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
  },
  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '20px 24px',
    borderBottom: '1px solid #e2e8f0',
  },
  modalTitle: {
    margin: 0,
    fontSize: '18px',
    fontWeight: '600',
    color: '#1a202c',
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#a0aec0',
    cursor: 'pointer',
  },
  modalBody: {
    padding: '24px',
  },
  formGroup: {
    marginBottom: '20px',
    flex: 1,
  },
  formRow: {
    display: 'flex',
    gap: '16px',
  },
  label: {
    display: 'block',
    fontSize: '13px',
    fontWeight: '600',
    color: '#4a5568',
    marginBottom: '6px',
  },
  input: {
    width: '100%',
    padding: '10px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    transition: 'border-color 0.2s',
    boxSizing: 'border-box',
  },
  hint: {
    display: 'block',
    marginTop: '4px',
    fontSize: '12px',
    color: '#a0aec0',
  },
  modalFooter: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
    padding: '16px 24px',
    borderTop: '1px solid #e2e8f0',
    background: '#f7fafc',
    borderRadius: '0 0 16px 16px',
  },
  cancelBtn: {
    padding: '10px 20px',
    background: 'white',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '500',
    cursor: 'pointer',
    color: '#4a5568',
  },
  saveBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '10px 20px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  ferpaNotice: {
    marginTop: '24px',
    padding: '12px 16px',
    background: '#f0f9ff',
    border: '1px solid #bae6fd',
    borderRadius: '8px',
    fontSize: '13px',
    color: '#0369a1',
    textAlign: 'center',
  },
};

// Add keyframes for spinner
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;
document.head.appendChild(styleSheet);

export default StudentManagement;
