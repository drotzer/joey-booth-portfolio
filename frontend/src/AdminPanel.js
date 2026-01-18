import React, { useState, useEffect } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';
import { get, post, del, put } from 'aws-amplify/api';
import {
  Building2, Users, Plus, Trash2, RefreshCw, Search,
  X, AlertTriangle, Check, Shield, MapPin, Edit2
} from 'lucide-react';

function AdminPanel({ schoolId, userRole = 'user', isSuperuser = false, isSupport = false }) {
  // Determine if user is a school_admin (limited admin access)
  const isSchoolAdmin = userRole === 'school_admin';
  const canManageSchools = isSuperuser || isSupport; // Only superuser/support can manage schools

  // Tab state - school_admin starts on 'booths', others on 'schools'
  const [activeTab, setActiveTab] = useState(canManageSchools ? 'schools' : 'booths');

  // Active school filter from parent (top-right dropdown)
  const activeSchoolFilter = schoolId === 'all' ? '' : schoolId;

  // Schools state
  const [schools, setSchools] = useState([]);
  const [showNewSchoolModal, setShowNewSchoolModal] = useState(false);
  const [newSchool, setNewSchool] = useState({ school_id: '', school_name: '', contact_email: '' });

  // Users state
  const [users, setUsers] = useState([]);
  const [userFilter, setUserFilter] = useState('');
  const [showNewUserModal, setShowNewUserModal] = useState(false);
  const [newUser, setNewUser] = useState({ username: '', email: '', school_id: '', role: 'user' });
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

  // Booths state
  const [booths, setBooths] = useState([]);
  const [boothFilter, setBoothFilter] = useState('');
  const [showBoothModal, setShowBoothModal] = useState(false);
  const [editingBooth, setEditingBooth] = useState(null);
  const [boothForm, setBoothForm] = useState({
    booth_id: '',
    school_id: '',
    location_type: 'classroom',
    location_name: '',
    teacher_username: '',
    tracks_attendance: true
  });
  const [teachers, setTeachers] = useState([]);

  // General state
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    if (activeTab === 'schools' && canManageSchools) {
      fetchSchools();
    } else if (activeTab === 'users') {
      fetchUsers();
      if (canManageSchools) fetchSchools(); // Need schools for filter dropdown (only for superuser/support)
      fetchBooths();  // Need booths for teacher assignment
    } else if (activeTab === 'booths') {
      fetchBooths();
      if (canManageSchools) fetchSchools();
      fetchTeachers();
    }
  }, [activeTab]);

  // Re-fetch data when global school filter changes
  useEffect(() => {
    if (activeTab === 'booths') {
      fetchBooths();
    } else if (activeTab === 'users') {
      fetchBooths(); // Re-fetch booths for teacher assignment dropdown
    }
  }, [activeSchoolFilter]);

  const showMessage = (text, type = 'success') => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: '', type: '' }), 5000);
  };

  const getAuthHeaders = async () => {
    const session = await fetchAuthSession();
    const token = session.tokens?.idToken?.toString();
    return { Authorization: token };
  };

  // ============== SCHOOLS ==============
  const fetchSchools = async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/admin/schools',
        options: { headers }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      setSchools(data.schools || []);
    } catch (e) {
      showMessage('Failed to load schools: ' + e.message, 'error');
    }
    setLoading(false);
  };

  const createSchool = async () => {
    if (!newSchool.school_id || !newSchool.school_name) {
      showMessage('School ID and Name are required', 'error');
      return;
    }
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = post({
        apiName: 'JoeyAPI',
        path: '/admin/schools',
        options: {
          headers,
          body: newSchool
        }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      showMessage(data.message || 'School created!');
      setShowNewSchoolModal(false);
      setNewSchool({ school_id: '', school_name: '', contact_email: '' });
      fetchSchools();
    } catch (e) {
      const errMsg = e.response?.body ? await e.response.body.json() : { error: e.message };
      showMessage(errMsg.error || 'Failed to create school', 'error');
    }
    setLoading(false);
  };

  // ============== USERS ==============
  const fetchUsers = async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const queryParams = userFilter ? { school_id: userFilter } : {};
      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/admin/users',
        options: { headers, queryParams }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      setUsers(data.users || []);
    } catch (e) {
      showMessage('Failed to load users: ' + e.message, 'error');
    }
    setLoading(false);
  };

  const createUser = async () => {
    if (!newUser.username || !newUser.email) {
      showMessage('Username and Email are required', 'error');
      return;
    }
    if (newUser.role !== 'superuser' && !newUser.school_id) {
      showMessage('School is required for non-superuser accounts', 'error');
      return;
    }
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = post({
        apiName: 'JoeyAPI',
        path: '/admin/users',
        options: {
          headers,
          body: newUser
        }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      showMessage(data.message || 'User created!');
      setShowNewUserModal(false);
      setNewUser({ username: '', email: '', school_id: '', role: 'user' });
      fetchUsers();
    } catch (e) {
      const errMsg = e.response?.body ? await e.response.body.json() : { error: e.message };
      showMessage(errMsg.error || 'Failed to create user', 'error');
    }
    setLoading(false);
  };

  const deleteUser = async (username) => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = del({
        apiName: 'JoeyAPI',
        path: `/admin/users/${username}`,
        options: { headers }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      showMessage(data.message || 'Deletion request submitted! Check your email to confirm.');
      setConfirmDelete(null);
      fetchUsers();
    } catch (e) {
      showMessage('Failed to delete user: ' + e.message, 'error');
    }
    setLoading(false);
  };

  const openEditUserModal = (user) => {
    setEditingUser({
      username: user.username,
      email: user.email,
      school_id: user.school_id || '',
      role: user.role || 'user',
      booth_id: user.booth_id || ''
    });
    setShowEditUserModal(true);
  };

  const updateUser = async () => {
    if (!editingUser) return;
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = put({
        apiName: 'JoeyAPI',
        path: `/admin/users/${editingUser.username}`,
        options: {
          headers,
          body: {
            role: editingUser.role,
            school_id: editingUser.school_id,
            booth_id: editingUser.booth_id
          }
        }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      showMessage(data.message || 'User updated successfully!');
      setShowEditUserModal(false);
      setEditingUser(null);
      fetchUsers();
    } catch (e) {
      const errMsg = e.response?.body ? await e.response.body.json() : { error: e.message };
      showMessage(errMsg.error || 'Failed to update user', 'error');
    }
    setLoading(false);
  };

  // ============== BOOTHS ==============
  const LOCATION_TYPES = ['classroom', 'library', 'cafeteria', 'gym', 'office', 'other'];

  const fetchBooths = async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      // Use local filter if set, otherwise use global school filter from top-right dropdown
      const filterSchool = boothFilter || activeSchoolFilter;
      const queryParams = filterSchool ? { school_id: filterSchool } : {};
      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/admin/booths',
        options: { headers, queryParams }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      setBooths(data.booths || []);
    } catch (e) {
      showMessage('Failed to load booths: ' + e.message, 'error');
    }
    setLoading(false);
  };

  const fetchTeachers = async () => {
    try {
      const headers = await getAuthHeaders();
      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/admin/users',
        options: { headers }
      });
      const { body } = await restOperation.response;
      const data = await body.json();
      // Filter to only teachers and users who could be assigned to booths
      const teacherUsers = (data.users || []).filter(u =>
        u.role === 'teacher' || u.role === 'user' || u.role === 'school_admin'
      );
      setTeachers(teacherUsers);
    } catch (e) {
      console.error('Failed to fetch teachers:', e);
    }
  };

  const openBoothModal = (booth = null) => {
    if (booth) {
      setEditingBooth(booth);
      setBoothForm({
        booth_id: booth.booth_id,
        school_id: booth.school_id || '',
        location_type: booth.location_type || 'classroom',
        location_name: booth.location_name || '',
        teacher_username: booth.teacher_username || '',
        tracks_attendance: booth.tracks_attendance !== false
      });
    } else {
      setEditingBooth(null);
      // For school_admin, pre-fill their school_id
      const defaultSchoolId = isSchoolAdmin ? schoolId : '';
      setBoothForm({
        booth_id: '',
        school_id: defaultSchoolId,
        location_type: 'classroom',
        location_name: '',
        teacher_username: '',
        tracks_attendance: true
      });
    }
    setShowBoothModal(true);
  };

  const saveBooth = async () => {
    if (!boothForm.booth_id || !boothForm.school_id) {
      showMessage('Booth ID and School are required', 'error');
      return;
    }
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      if (editingBooth) {
        // Update existing booth
        const restOperation = put({
          apiName: 'JoeyAPI',
          path: `/admin/booths/${boothForm.booth_id}`,
          options: { headers, body: boothForm }
        });
        await restOperation.response;
        showMessage('Booth updated successfully!');
      } else {
        // Create new booth
        const restOperation = post({
          apiName: 'JoeyAPI',
          path: '/admin/booths',
          options: { headers, body: boothForm }
        });
        await restOperation.response;
        showMessage('Booth created successfully!');
      }
      setShowBoothModal(false);
      fetchBooths();
    } catch (e) {
      const errMsg = e.response?.body ? await e.response.body.json() : { error: e.message };
      showMessage(errMsg.error || 'Failed to save booth', 'error');
    }
    setLoading(false);
  };

  const deleteBooth = async (boothId) => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const restOperation = del({
        apiName: 'JoeyAPI',
        path: `/admin/booths/${boothId}`,
        options: { headers }
      });
      await restOperation.response;
      showMessage('Booth deleted successfully!');
      setConfirmDelete(null);
      fetchBooths();
    } catch (e) {
      showMessage('Failed to delete booth: ' + e.message, 'error');
    }
    setLoading(false);
  };

  // ============== RENDER ==============
  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <Shield size={28} style={{ color: '#667eea' }} />
          <div>
            <h1 style={styles.title}>Admin Control Panel</h1>
            <p style={styles.subtitle}>Manage schools and users</p>
          </div>
        </div>
      </div>

      {/* Message Banner */}
      {message.text && (
        <div style={{
          ...styles.messageBanner,
          background: message.type === 'error' ? '#fed7d7' : '#c6f6d5',
          color: message.type === 'error' ? '#c53030' : '#276749'
        }}>
          {message.type === 'error' ? <AlertTriangle size={18} /> : <Check size={18} />}
          {message.text}
        </div>
      )}

      {/* Tabs */}
      <div style={styles.tabs}>
        {canManageSchools && (
          <button
            style={{ ...styles.tab, ...(activeTab === 'schools' ? styles.activeTab : {}) }}
            onClick={() => setActiveTab('schools')}
          >
            <Building2 size={18} /> Schools
          </button>
        )}
        <button
          style={{ ...styles.tab, ...(activeTab === 'booths' ? styles.activeTab : {}) }}
          onClick={() => setActiveTab('booths')}
        >
          <MapPin size={18} /> Booths
        </button>
        <button
          style={{ ...styles.tab, ...(activeTab === 'users' ? styles.activeTab : {}) }}
          onClick={() => setActiveTab('users')}
        >
          <Users size={18} /> Users
        </button>
      </div>

      {/* Content */}
      <div style={styles.content}>
        {activeTab === 'booths' ? (
          <>
            {/* Booths Toolbar */}
            <div style={styles.toolbar}>
              <button style={styles.primaryBtn} onClick={() => openBoothModal()}>
                <Plus size={18} /> Add Booth
              </button>
              {canManageSchools && (
                <div style={styles.filterGroup}>
                  <select
                    style={styles.select}
                    value={boothFilter}
                    onChange={(e) => setBoothFilter(e.target.value)}
                  >
                    <option value="">All Schools</option>
                    {schools.map(s => (
                      <option key={s.school_id} value={s.school_id}>{s.school_name}</option>
                    ))}
                  </select>
                  <button style={styles.secondaryBtn} onClick={fetchBooths} disabled={loading}>
                    <Search size={16} /> Filter
                  </button>
                </div>
              )}
              <button style={styles.secondaryBtn} onClick={fetchBooths} disabled={loading}>
                <RefreshCw size={16} /> Refresh
              </button>
            </div>

            {/* Booths Table */}
            <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Booth ID</th>
                    <th style={styles.th}>School</th>
                    <th style={styles.th}>Location</th>
                    <th style={styles.th}>Type</th>
                    <th style={styles.th}>Teacher</th>
                    <th style={styles.th}>Attendance</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {booths.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={styles.emptyRow}>No booths found</td>
                    </tr>
                  ) : (
                    booths.map(booth => (
                      <tr key={booth.booth_id}>
                        <td style={styles.td}><strong>{booth.booth_id}</strong></td>
                        <td style={styles.td}>{booth.school_id}</td>
                        <td style={styles.td}>{booth.location_name || '-'}</td>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.typeBadge,
                            background: booth.location_type === 'classroom' ? '#667eea' :
                                       booth.location_type === 'library' ? '#48bb78' :
                                       booth.location_type === 'cafeteria' ? '#ed8936' :
                                       booth.location_type === 'gym' ? '#e53e3e' : '#a0aec0'
                          }}>
                            {booth.location_type || 'other'}
                          </span>
                        </td>
                        <td style={styles.td}>{booth.teacher_username || '-'}</td>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.statusBadge,
                            background: booth.tracks_attendance ? '#c6f6d5' : '#fed7d7',
                            color: booth.tracks_attendance ? '#276749' : '#c53030'
                          }}>
                            {booth.tracks_attendance ? 'Yes' : 'No'}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <span style={styles.statusBadge}>{booth.status || 'active'}</span>
                        </td>
                        <td style={styles.td}>
                          <div style={styles.actions}>
                            <button
                              style={styles.actionBtn}
                              onClick={() => openBoothModal(booth)}
                              title="Edit Booth"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              style={{ ...styles.actionBtn, color: '#c53030' }}
                              onClick={() => setConfirmDelete({ type: 'booth', ...booth })}
                              title="Delete Booth"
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
          </>
        ) : activeTab === 'schools' ? (
          <>
            {/* Schools Toolbar */}
            <div style={styles.toolbar}>
              <button style={styles.primaryBtn} onClick={() => setShowNewSchoolModal(true)}>
                <Plus size={18} /> Add School
              </button>
              <button style={styles.secondaryBtn} onClick={fetchSchools} disabled={loading}>
                <RefreshCw size={16} className={loading ? 'spin' : ''} /> Refresh
              </button>
            </div>

            {/* Schools Table */}
            <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>School ID</th>
                    <th style={styles.th}>Name</th>
                    <th style={styles.th}>Contact Email</th>
                    <th style={styles.th}>Users</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {schools.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={styles.emptyRow}>No schools found</td>
                    </tr>
                  ) : (
                    schools.map(school => (
                      <tr key={school.school_id}>
                        <td style={styles.td}><strong>{school.school_id}</strong></td>
                        <td style={styles.td}>{school.school_name}</td>
                        <td style={styles.td}>{school.contact_email || '-'}</td>
                        <td style={styles.td}>{school.user_count || 0}</td>
                        <td style={styles.td}>
                          <span style={styles.statusBadge}>{school.status || 'active'}</span>
                        </td>
                        <td style={styles.td}>{school.created_at?.split('T')[0] || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            {/* Users Toolbar */}
            <div style={styles.toolbar}>
              <button style={styles.primaryBtn} onClick={() => setShowNewUserModal(true)}>
                <Plus size={18} /> Add User
              </button>
              {canManageSchools && (
                <div style={styles.filterGroup}>
                  <select
                    style={styles.select}
                    value={userFilter}
                    onChange={(e) => setUserFilter(e.target.value)}
                  >
                    <option value="">All Schools</option>
                    {schools.map(s => (
                      <option key={s.school_id} value={s.school_id}>{s.school_name}</option>
                    ))}
                  </select>
                  <button style={styles.secondaryBtn} onClick={fetchUsers} disabled={loading}>
                    <Search size={16} /> Filter
                  </button>
                </div>
              )}
              <button style={styles.secondaryBtn} onClick={fetchUsers} disabled={loading}>
                <RefreshCw size={16} /> Refresh
              </button>
            </div>

            {/* Users Table */}
            <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Username</th>
                    <th style={styles.th}>Email</th>
                    <th style={styles.th}>School</th>
                    <th style={styles.th}>Role</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={styles.emptyRow}>No users found</td>
                    </tr>
                  ) : (
                    users.map(user => (
                      <tr key={user.username}>
                        <td style={styles.td}><strong>{user.username}</strong></td>
                        <td style={styles.td}>{user.email}</td>
                        <td style={styles.td}>{user.school_id || '-'}</td>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.roleBadge,
                            background: user.role === 'superuser' ? '#667eea' :
                                       user.role === 'support' ? '#805ad5' :
                                       user.role === 'school_admin' ? '#48bb78' :
                                       user.role === 'teacher' ? '#ed8936' : '#a0aec0'
                          }}>
                            {user.role}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.statusBadge,
                            background: user.status === 'CONFIRMED' ? '#c6f6d5' : '#fef3c7',
                            color: user.status === 'CONFIRMED' ? '#276749' : '#92400e'
                          }}>
                            {user.status}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <div style={styles.actions}>
                            <button
                              style={styles.actionBtn}
                              onClick={() => openEditUserModal(user)}
                              title="Edit User"
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              style={{ ...styles.actionBtn, color: '#c53030' }}
                              onClick={() => setConfirmDelete(user)}
                              title="Delete User"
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
          </>
        )}
      </div>

      {/* New School Modal */}
      {showNewSchoolModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>Add New School</h2>
              <button style={styles.closeBtn} onClick={() => setShowNewSchoolModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label style={styles.label}>School ID *</label>
                <input
                  style={styles.input}
                  placeholder="e.g., lincoln_elementary"
                  value={newSchool.school_id}
                  onChange={(e) => setNewSchool({ ...newSchool, school_id: e.target.value })}
                />
                <span style={styles.hint}>Alphanumeric, underscores, hyphens only</span>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>School Name *</label>
                <input
                  style={styles.input}
                  placeholder="e.g., Lincoln Elementary School"
                  value={newSchool.school_name}
                  onChange={(e) => setNewSchool({ ...newSchool, school_name: e.target.value })}
                />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Contact Email</label>
                <input
                  style={styles.input}
                  type="email"
                  placeholder="admin@school.edu"
                  value={newSchool.contact_email}
                  onChange={(e) => setNewSchool({ ...newSchool, contact_email: e.target.value })}
                />
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.secondaryBtn} onClick={() => setShowNewSchoolModal(false)}>
                Cancel
              </button>
              <button style={styles.primaryBtn} onClick={createSchool} disabled={loading}>
                {loading ? 'Creating...' : 'Create School'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New User Modal */}
      {showNewUserModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>Add New User</h2>
              <button style={styles.closeBtn} onClick={() => setShowNewUserModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Username *</label>
                <input
                  style={styles.input}
                  placeholder="e.g., jsmith"
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Email *</label>
                <input
                  style={styles.input}
                  type="email"
                  placeholder="user@school.edu"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                />
                <span style={styles.hint}>Temporary password will be sent here</span>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Role</label>
                <select
                  style={styles.input}
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                >
                  <option value="user">User (View Only)</option>
                  <option value="teacher">Teacher (Classroom Access)</option>
                  <option value="school_admin">School Admin</option>
                  {/* Only superuser/support can create support or superuser roles */}
                  {canManageSchools && <option value="support">Support (View All Schools)</option>}
                  {isSuperuser && <option value="superuser">Superuser (Full Access)</option>}
                </select>
                <span style={styles.hint}>
                  {newUser.role === 'support' && 'Can view all schools but cannot delete superusers'}
                  {newUser.role === 'superuser' && 'Full system access including user deletion'}
                  {newUser.role === 'school_admin' && 'Can manage their assigned school'}
                  {newUser.role === 'teacher' && 'Can view attendance for their assigned booth'}
                  {newUser.role === 'user' && 'View-only access to assigned school'}
                </span>
              </div>
              {/* Only show school selector for non-admin roles, and hide for school_admin users */}
              {!['support', 'superuser'].includes(newUser.role) && canManageSchools && (
                <div style={styles.formGroup}>
                  <label style={styles.label}>School *</label>
                  <select
                    style={styles.input}
                    value={newUser.school_id}
                    onChange={(e) => setNewUser({ ...newUser, school_id: e.target.value })}
                  >
                    <option value="">Select a school</option>
                    {schools.map(s => (
                      <option key={s.school_id} value={s.school_id}>{s.school_name}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.secondaryBtn} onClick={() => setShowNewUserModal(false)}>
                Cancel
              </button>
              <button style={styles.primaryBtn} onClick={createUser} disabled={loading}>
                {loading ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {showEditUserModal && editingUser && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>
                <Edit2 size={24} style={{ color: '#667eea' }} />
                Edit User
              </h2>
              <button style={styles.closeBtn} onClick={() => { setShowEditUserModal(false); setEditingUser(null); }}>
                <X size={20} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Username</label>
                <input
                  style={{ ...styles.input, background: '#f7fafc' }}
                  value={editingUser.username}
                  disabled
                />
                <span style={styles.hint}>Username cannot be changed</span>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Email</label>
                <input
                  style={{ ...styles.input, background: '#f7fafc' }}
                  value={editingUser.email}
                  disabled
                />
                <span style={styles.hint}>Email cannot be changed</span>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Role</label>
                <select
                  style={styles.input}
                  value={editingUser.role}
                  onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
                >
                  <option value="user">User (View Only)</option>
                  <option value="teacher">Teacher (Classroom Access)</option>
                  <option value="school_admin">School Admin</option>
                  {/* Only superuser/support can assign support or superuser roles */}
                  {canManageSchools && <option value="support">Support (View All Schools)</option>}
                  {isSuperuser && <option value="superuser">Superuser (Full Access)</option>}
                </select>
                <span style={styles.hint}>
                  {editingUser.role === 'support' && 'Can view all schools but cannot delete superusers'}
                  {editingUser.role === 'superuser' && 'Full system access including user deletion'}
                  {editingUser.role === 'school_admin' && 'Can manage their assigned school'}
                  {editingUser.role === 'teacher' && 'Can view attendance for their assigned booth'}
                  {editingUser.role === 'user' && 'View-only access to assigned school'}
                </span>
              </div>
              {/* Only show school selector for non-admin roles, and hide for school_admin users */}
              {!['support', 'superuser'].includes(editingUser.role) && canManageSchools && (
                <div style={styles.formGroup}>
                  <label style={styles.label}>School</label>
                  <select
                    style={styles.input}
                    value={editingUser.school_id}
                    onChange={(e) => setEditingUser({ ...editingUser, school_id: e.target.value })}
                  >
                    <option value="">Select a school</option>
                    {schools.map(s => (
                      <option key={s.school_id} value={s.school_id}>{s.school_name}</option>
                    ))}
                  </select>
                </div>
              )}
              {editingUser.role === 'teacher' && (
                <div style={styles.formGroup}>
                  <label style={styles.label}>Assigned Booth</label>
                  <select
                    style={styles.input}
                    value={editingUser.booth_id}
                    onChange={(e) => setEditingUser({ ...editingUser, booth_id: e.target.value })}
                  >
                    <option value="">No booth assigned</option>
                    {booths
                      .filter(b => !editingUser.school_id || b.school_id === editingUser.school_id)
                      .map(b => (
                        <option key={b.booth_id} value={b.booth_id}>
                          {b.location_name || b.booth_id} ({b.location_type})
                        </option>
                      ))}
                  </select>
                  <span style={styles.hint}>Teacher can only view attendance for their assigned booth</span>
                </div>
              )}
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.secondaryBtn} onClick={() => { setShowEditUserModal(false); setEditingUser(null); }}>
                Cancel
              </button>
              <button style={styles.primaryBtn} onClick={updateUser} disabled={loading}>
                {loading ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Booth Modal */}
      {showBoothModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>
                <MapPin size={24} style={{ color: '#667eea' }} />
                {editingBooth ? 'Edit Booth' : 'Add New Booth'}
              </h2>
              <button style={styles.closeBtn} onClick={() => setShowBoothModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div style={styles.modalBody}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Booth ID *</label>
                <input
                  style={styles.input}
                  placeholder="e.g., booth_rm101"
                  value={boothForm.booth_id}
                  onChange={(e) => setBoothForm({ ...boothForm, booth_id: e.target.value })}
                  disabled={!!editingBooth}
                />
                <span style={styles.hint}>Unique identifier for this ESP32 device</span>
              </div>
              {/* Only show school selector for superuser/support */}
              {canManageSchools ? (
                <div style={styles.formGroup}>
                  <label style={styles.label}>School *</label>
                  <select
                    style={styles.input}
                    value={boothForm.school_id}
                    onChange={(e) => setBoothForm({ ...boothForm, school_id: e.target.value })}
                  >
                    <option value="">Select a school</option>
                    {schools.map(s => (
                      <option key={s.school_id} value={s.school_id}>{s.school_name}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <div style={styles.formGroup}>
                  <label style={styles.label}>School</label>
                  <input
                    style={{ ...styles.input, background: '#f7fafc' }}
                    value={schoolId || 'Your School'}
                    disabled
                  />
                  <span style={styles.hint}>Booth will be created for your school</span>
                </div>
              )}
              <div style={styles.formGroup}>
                <label style={styles.label}>Location Type</label>
                <select
                  style={styles.input}
                  value={boothForm.location_type}
                  onChange={(e) => {
                    const newType = e.target.value;
                    setBoothForm({
                      ...boothForm,
                      location_type: newType,
                      tracks_attendance: newType === 'classroom'
                    });
                  }}
                >
                  {LOCATION_TYPES.map(t => (
                    <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                  ))}
                </select>
                <span style={styles.hint}>
                  {boothForm.location_type === 'classroom' && 'Classrooms track attendance by default'}
                  {boothForm.location_type !== 'classroom' && 'Non-classroom locations track emotions only'}
                </span>
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Location Name</label>
                <input
                  style={styles.input}
                  placeholder="e.g., Room 101, Main Library"
                  value={boothForm.location_name}
                  onChange={(e) => setBoothForm({ ...boothForm, location_name: e.target.value })}
                />
              </div>
              <div style={styles.formGroup}>
                <label style={styles.label}>Assigned Teacher</label>
                <select
                  style={styles.input}
                  value={boothForm.teacher_username}
                  onChange={(e) => setBoothForm({ ...boothForm, teacher_username: e.target.value })}
                >
                  <option value="">No teacher assigned</option>
                  {teachers
                    .filter(t => !boothForm.school_id || t.school_id === boothForm.school_id)
                    .map(t => (
                      <option key={t.username} value={t.username}>
                        {t.username} ({t.email})
                      </option>
                    ))}
                </select>
                <span style={styles.hint}>Teacher will be upgraded to teacher role and can view this booth's attendance</span>
              </div>
              <div style={styles.formGroup}>
                <label style={{ ...styles.label, display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <input
                    type="checkbox"
                    checked={boothForm.tracks_attendance}
                    onChange={(e) => setBoothForm({ ...boothForm, tracks_attendance: e.target.checked })}
                    style={{ width: 'auto' }}
                  />
                  Track Attendance
                </label>
                <span style={styles.hint}>
                  When enabled, first daily check-in marks student as present
                </span>
              </div>
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.secondaryBtn} onClick={() => setShowBoothModal(false)}>
                Cancel
              </button>
              <button style={styles.primaryBtn} onClick={saveBooth} disabled={loading}>
                {loading ? 'Saving...' : (editingBooth ? 'Update Booth' : 'Create Booth')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2 style={{ ...styles.modalTitle, color: '#c53030' }}>
                <AlertTriangle size={24} /> Confirm Deletion
              </h2>
              <button style={styles.closeBtn} onClick={() => setConfirmDelete(null)}>
                <X size={20} />
              </button>
            </div>
            <div style={styles.modalBody}>
              {confirmDelete.type === 'booth' ? (
                <>
                  <p>Are you sure you want to delete booth <strong>{confirmDelete.booth_id}</strong>?</p>
                  <p style={{ color: '#718096', fontSize: '14px' }}>
                    Location: {confirmDelete.location_name || confirmDelete.location_type || 'N/A'}<br />
                    School: {confirmDelete.school_id || 'N/A'}
                  </p>
                </>
              ) : (
                <>
                  <p>Are you sure you want to delete user <strong>{confirmDelete.username}</strong>?</p>
                  <p style={{ color: '#718096', fontSize: '14px' }}>
                    Email: {confirmDelete.email}<br />
                    School: {confirmDelete.school_id || 'N/A'}
                  </p>
                  <div style={styles.warningBox}>
                    <AlertTriangle size={18} />
                    <span>A confirmation email will be sent to your superuser email. You must click the link to complete the deletion.</span>
                  </div>
                </>
              )}
            </div>
            <div style={styles.modalFooter}>
              <button style={styles.secondaryBtn} onClick={() => setConfirmDelete(null)}>
                Cancel
              </button>
              <button
                style={{ ...styles.primaryBtn, background: '#c53030' }}
                onClick={() => confirmDelete.type === 'booth'
                  ? deleteBooth(confirmDelete.booth_id)
                  : deleteUser(confirmDelete.username)
                }
                disabled={loading}
              >
                {loading ? 'Processing...' : (confirmDelete.type === 'booth' ? 'Delete Booth' : 'Request Deletion')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    background: '#ffffff',
    borderRadius: '16px',
    boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
    overflow: 'hidden',
  },
  header: {
    padding: '24px 30px',
    borderBottom: '1px solid #e2e8f0',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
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
    margin: 0,
    color: '#718096',
    fontSize: '14px',
  },
  messageBanner: {
    padding: '12px 20px',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    fontSize: '14px',
    fontWeight: '500',
  },
  tabs: {
    display: 'flex',
    borderBottom: '1px solid #e2e8f0',
    padding: '0 20px',
  },
  tab: {
    padding: '16px 24px',
    background: 'none',
    border: 'none',
    borderBottom: '3px solid transparent',
    cursor: 'pointer',
    fontSize: '15px',
    fontWeight: '500',
    color: '#718096',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    transition: 'all 0.2s',
  },
  activeTab: {
    color: '#667eea',
    borderBottomColor: '#667eea',
  },
  content: {
    padding: '24px',
  },
  toolbar: {
    display: 'flex',
    gap: '12px',
    marginBottom: '20px',
    flexWrap: 'wrap',
  },
  filterGroup: {
    display: 'flex',
    gap: '8px',
  },
  primaryBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '10px 18px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '500',
  },
  secondaryBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '10px 16px',
    background: '#f7fafc',
    color: '#4a5568',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '14px',
  },
  select: {
    padding: '10px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    minWidth: '180px',
  },
  tableContainer: {
    overflowX: 'auto',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
  },
  th: {
    textAlign: 'left',
    padding: '14px 16px',
    background: '#f7fafc',
    color: '#4a5568',
    fontWeight: '600',
    fontSize: '13px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    borderBottom: '1px solid #e2e8f0',
  },
  td: {
    padding: '14px 16px',
    borderBottom: '1px solid #f1f5f9',
    fontSize: '14px',
    color: '#2d3748',
  },
  emptyRow: {
    textAlign: 'center',
    padding: '40px',
    color: '#a0aec0',
    fontStyle: 'italic',
  },
  statusBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    background: '#c6f6d5',
    color: '#276749',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  typeBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    color: 'white',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  roleBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    color: 'white',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '500',
  },
  actions: {
    display: 'flex',
    gap: '8px',
  },
  actionBtn: {
    padding: '6px',
    background: '#f7fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '6px',
    cursor: 'pointer',
    color: '#4a5568',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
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
    width: '100%',
    maxWidth: '500px',
    maxHeight: '90vh',
    overflow: 'auto',
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
  },
  modalHeader: {
    padding: '20px 24px',
    borderBottom: '1px solid #e2e8f0',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    margin: 0,
    fontSize: '20px',
    fontWeight: '600',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  closeBtn: {
    padding: '4px',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#a0aec0',
  },
  modalBody: {
    padding: '24px',
  },
  modalFooter: {
    padding: '16px 24px',
    borderTop: '1px solid #e2e8f0',
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '12px',
  },
  formGroup: {
    marginBottom: '20px',
  },
  label: {
    display: 'block',
    marginBottom: '8px',
    fontSize: '14px',
    fontWeight: '500',
    color: '#4a5568',
  },
  input: {
    width: '100%',
    padding: '12px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    fontSize: '14px',
    boxSizing: 'border-box',
  },
  hint: {
    display: 'block',
    marginTop: '6px',
    fontSize: '12px',
    color: '#a0aec0',
  },
  warningBox: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '10px',
    padding: '14px',
    background: '#fef3c7',
    borderRadius: '8px',
    color: '#92400e',
    fontSize: '13px',
    marginTop: '16px',
  },
};

export default AdminPanel;
