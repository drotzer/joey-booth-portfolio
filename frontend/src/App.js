import React, { useState, useEffect } from 'react';
import { Amplify } from 'aws-amplify';
import { Authenticator, ThemeProvider, useAuthenticator } from '@aws-amplify/ui-react';
import { fetchAuthSession, fetchUserAttributes } from 'aws-amplify/auth';
import { get } from 'aws-amplify/api';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { LayoutDashboard, FileText, Settings as SettingsIcon, Users, ChevronDown, Shield, Cog, ClipboardCheck, Check, Circle } from 'lucide-react';
import '@aws-amplify/ui-react/styles.css';

import awsConfig from './aws-exports';
import HeatmapGrid from './HeatmapGrid';
import LogTable from './LogTable';
import Settings from './Settings';
import StudentManagement from './StudentManagement';
import AdminPanel from './AdminPanel';
import Attendance from './Attendance';

// --- AMPLIFY CONFIGURATION ---
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: awsConfig.Auth.userPoolId,
      userPoolClientId: awsConfig.Auth.userPoolWebClientId,
    }
  },
  API: {
    REST: {
      JoeyAPI: {
        endpoint: awsConfig.API.endpoints[0].endpoint,
        region: awsConfig.API.endpoints[0].region
      }
    }
  }
});

// --- CUSTOM THEME FOR LOGIN PAGE ---
const authTheme = {
  name: 'joey-booth-theme',
  tokens: {
    colors: {
      brand: {
        primary: {
          10: '#e8f4fd',
          20: '#c5e4f9',
          40: '#7ec8f0',
          60: '#3ba3e0',
          80: '#1a7ab8',
          90: '#0f5a8a',
          100: '#0a3d5c',
        },
      },
    },
    components: {
      authenticator: {
        router: {
          borderWidth: '0',
          boxShadow: '0 20px 60px rgba(0, 0, 0, 0.15)',
        },
      },
      button: {
        primary: {
          backgroundColor: { value: '{colors.brand.primary.80}' },
          _hover: {
            backgroundColor: { value: '{colors.brand.primary.90}' },
          },
        },
      },
      fieldcontrol: {
        borderColor: { value: '#e2e8f0' },
        _focus: {
          borderColor: { value: '{colors.brand.primary.60}' },
        },
      },
      tabs: {
        item: {
          _active: {
            color: { value: '{colors.brand.primary.80}' },
            borderColor: { value: '{colors.brand.primary.80}' },
          },
        },
      },
    },
  },
};

const formFields = {
  signIn: {
    username: {
      placeholder: 'Enter your username',
      label: 'Username',
    },
    password: {
      placeholder: 'Enter your password',
      label: 'Password',
    },
  },
  signUp: {
    username: { order: 1, placeholder: 'Choose a username' },
    email: { order: 2, label: 'Email', isRequired: true, placeholder: 'your@email.com' },
    password: { order: 3, placeholder: 'Create a password' },
    confirm_password: { order: 4, placeholder: 'Confirm your password' }
  },
  resetPassword: {
    username: {
      placeholder: 'Enter your username',
      label: 'Username',
    },
  },
  confirmResetPassword: {
    confirmation_code: {
      placeholder: 'Enter the code sent to your email',
      label: 'Confirmation Code',
    },
    password: {
      placeholder: 'Enter your new password',
      label: 'New Password',
    },
    confirm_password: {
      placeholder: 'Confirm your new password',
      label: 'Confirm Password',
    },
  },
  forceNewPassword: {
    password: {
      placeholder: 'Enter your new password',
      label: 'New Password',
    },
  },
};

// Password requirements checker component
const PasswordRequirements = ({ password }) => {
  const requirements = [
    { label: 'At least 8 characters', test: (p) => p.length >= 8 },
    { label: 'One lowercase letter', test: (p) => /[a-z]/.test(p) },
    { label: 'One uppercase letter', test: (p) => /[A-Z]/.test(p) },
    { label: 'One number', test: (p) => /[0-9]/.test(p) },
    { label: 'One special character (!@#$%^&*)', test: (p) => /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(p) },
  ];

  return (
    <div style={passwordStyles.container}>
      <p style={passwordStyles.title}>Password Requirements:</p>
      {requirements.map((req, idx) => {
        const met = password ? req.test(password) : false;
        return (
          <div key={idx} style={passwordStyles.requirement}>
            {met ? (
              <Check size={14} style={{ color: '#38a169', marginRight: '8px' }} />
            ) : (
              <Circle size={14} style={{ color: '#a0aec0', marginRight: '8px' }} />
            )}
            <span style={{ color: met ? '#38a169' : '#718096' }}>{req.label}</span>
          </div>
        );
      })}
    </div>
  );
};

const passwordStyles = {
  container: {
    background: '#f7fafc',
    borderRadius: '8px',
    padding: '12px 16px',
    marginTop: '8px',
    marginBottom: '16px',
    fontSize: '13px',
  },
  title: {
    margin: '0 0 8px 0',
    fontWeight: '600',
    color: '#4a5568',
  },
  requirement: {
    display: 'flex',
    alignItems: 'center',
    marginBottom: '4px',
  },
};

// --- CUSTOM LOGIN COMPONENTS ---
const LoginHeader = () => (
  <div style={loginStyles.header}>
    <div style={loginStyles.logoContainer}>
      <div style={loginStyles.logoIcon}>JB</div>
      <div>
        <h1 style={loginStyles.logoText}>Joey Booth</h1>
        <p style={loginStyles.logoSubtext}>School Climate Dashboard</p>
      </div>
    </div>
  </div>
);

const LoginFooter = () => (
  <div style={loginStyles.footer}>
    <p>Empowering schools to understand student wellbeing</p>
    <div style={loginStyles.footerLinks}>
      <span>FERPA Compliant</span>
      <span>|</span>
      <span>Secure</span>
      <span>|</span>
      <span>Private</span>
    </div>
  </div>
);

const loginStyles = {
  header: {
    textAlign: 'center',
    marginBottom: '20px',
  },
  logoContainer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    marginBottom: '10px',
  },
  logoIcon: {
    width: '48px',
    height: '48px',
    background: 'linear-gradient(135deg, #1a7ab8 0%, #0f5a8a 100%)',
    borderRadius: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'white',
    fontWeight: 'bold',
    fontSize: '18px',
  },
  logoText: {
    margin: 0,
    fontSize: '24px',
    fontWeight: '700',
    color: '#1a202c',
  },
  logoSubtext: {
    margin: 0,
    fontSize: '13px',
    color: '#718096',
  },
  footer: {
    textAlign: 'center',
    marginTop: '20px',
    color: '#718096',
    fontSize: '12px',
  },
  footerLinks: {
    display: 'flex',
    justifyContent: 'center',
    gap: '10px',
    marginTop: '8px',
    color: '#a0aec0',
  },
};

// --- MAIN APPLICATION ---
function AppContent({ signOut, user }) {
  const [selectedSchool, setSelectedSchool] = useState(null);
  const [schools, setSchools] = useState([]);
  const [showSchoolDropdown, setShowSchoolDropdown] = useState(false);
  const [userAttributes, setUserAttributes] = useState({});
  const [attributesLoaded, setAttributesLoaded] = useState(false);

  // Fetch user attributes on mount
  useEffect(() => {
    const loadUserAttributes = async () => {
      try {
        const attributes = await fetchUserAttributes();
        console.log('User attributes loaded:', attributes);
        setUserAttributes(attributes);
      } catch (error) {
        console.error('Error fetching user attributes:', error);
      } finally {
        setAttributesLoaded(true);
      }
    };
    loadUserAttributes();
  }, []);

  // Get user attributes from fetched data
  const userRole = userAttributes['custom:role'] || 'user';
  const userSchoolId = userAttributes['custom:school_id'];
  const userBoothId = userAttributes['custom:booth_id'];
  const userEmail = userAttributes.email || '';

  // Superuser check: via role attribute OR email whitelist
  const SUPERUSER_EMAILS = ['your-admin-email@example.com'];  // Replace with your superuser email
  const isSuperuser = userRole === 'superuser' || SUPERUSER_EMAILS.includes(userEmail);

  // Support users can view all schools and access admin panel (but with restrictions)
  const isSupport = userRole === 'support';

  // Teacher role - can only see their booth's data
  const isTeacher = userRole === 'teacher';

  // School admin role - can manage their own school
  const isSchoolAdmin = userRole === 'school_admin';

  // Has admin access (superuser, support, or school_admin)
  const hasAdminAccess = isSuperuser || isSupport || isSchoolAdmin;

  // Can view attendance (teachers, school_admin, support, superuser)
  const canViewAttendance = isTeacher || hasAdminAccess;

  // Can view all schools (superuser or support)
  const canViewAllSchools = isSuperuser || isSupport;

  // Can access settings (has a school assigned OR can view all schools)
  const canAccessSettings = userSchoolId || canViewAllSchools;

  // Determine active school
  const activeSchool = selectedSchool || userSchoolId || 'all';

  // Fetch schools list for users who can view all
  useEffect(() => {
    if (attributesLoaded && canViewAllSchools) {
      fetchSchools();
    }
  }, [attributesLoaded, canViewAllSchools]);

  const fetchSchools = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      if (!token) return;

      const restOperation = get({
        apiName: 'JoeyAPI',
        path: '/reports',
        options: {
          headers: { Authorization: token },
          queryParams: { schools: 'list' }
        }
      });

      const { body } = await restOperation.response;
      const data = await body.json();
      if (data.schools) {
        setSchools(data.schools);
      }
    } catch (e) {
      console.log('Could not fetch schools list');
    }
  };

  // Show loading while attributes are being fetched
  if (!attributesLoaded) {
    return (
      <div style={{ minHeight: '100vh', background: '#f7f8fc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: '#718096' }}>
          <div style={{ fontSize: '18px', marginBottom: '8px' }}>Loading...</div>
        </div>
      </div>
    );
  }

  return (
    <Router>
      <div style={{ minHeight: '100vh', background: '#f7f8fc', display: 'flex', flexDirection: 'column' }}>

        {/* TOP NAVIGATION BAR */}
        <nav style={styles.nav}>
          <div style={styles.logoSection}>
            <div style={styles.logoBox}>JB</div>
            <div>
              <div style={styles.logoText}>Joey Booth</div>
              <div style={styles.logoSubtext}>Command Center</div>
            </div>
          </div>

          <div style={styles.links}>
            <Link to="/" style={styles.link}>
              <LayoutDashboard size={18} /> Live Radar
            </Link>
            <Link to="/logs" style={styles.link}>
              <FileText size={18} /> Logs
            </Link>
            <Link to="/students" style={styles.link}>
              <Users size={18} /> Students
            </Link>
            {canAccessSettings && (
              <Link to="/settings" style={styles.link}>
                <SettingsIcon size={18} /> Settings
              </Link>
            )}
            {canViewAttendance && (
              <Link to="/attendance" style={styles.attendanceLink}>
                <ClipboardCheck size={18} /> Attendance
              </Link>
            )}
            {hasAdminAccess && (
              <Link to="/admin" style={styles.adminLink}>
                <Cog size={18} /> Admin
              </Link>
            )}
          </div>

          <div style={styles.rightSection}>
            {/* School Selector for users who can view all schools */}
            {canViewAllSchools && (
              <div style={styles.schoolSelector}>
                <button
                  style={styles.schoolBtn}
                  onClick={() => setShowSchoolDropdown(!showSchoolDropdown)}
                >
                  <Shield size={14} style={{ color: '#f59e0b' }} />
                  {selectedSchool || 'All Schools'}
                  <ChevronDown size={14} />
                </button>
                {showSchoolDropdown && (
                  <div style={styles.dropdown}>
                    <div
                      style={styles.dropdownItem}
                      onClick={() => { setSelectedSchool(null); setShowSchoolDropdown(false); }}
                    >
                      All Schools
                    </div>
                    {schools.map(school => (
                      <div
                        key={school.school_id}
                        style={styles.dropdownItem}
                        onClick={() => { setSelectedSchool(school.school_id); setShowSchoolDropdown(false); }}
                      >
                        {school.school_name || school.school_id}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Regular user school badge */}
            {!canViewAllSchools && userSchoolId && (
              <span style={styles.badge}>{userSchoolId}</span>
            )}

            <div style={styles.userInfo}>
              <span style={styles.userName}>{user?.username}</span>
              {isSuperuser && <span style={styles.roleBadge}>SUPERUSER</span>}
              {isSupport && <span style={{ ...styles.roleBadge, background: '#48bb78' }}>SUPPORT</span>}
              {isTeacher && <span style={{ ...styles.roleBadge, background: '#3182ce' }}>TEACHER</span>}
            </div>
            <button onClick={signOut} style={styles.signOutBtn}>Sign Out</button>
          </div>
        </nav>

        {/* PAGE CONTENT */}
        <main style={{ padding: '30px', flex: 1 }}>
          <Routes>
            <Route path="/" element={<HeatmapGrid schoolId={activeSchool} />} />
            <Route path="/logs" element={<LogTable schoolId={activeSchool} />} />
            <Route path="/students" element={<StudentManagement schoolId={activeSchool} />} />
            {canAccessSettings && (
              <Route path="/settings" element={<Settings schoolId={activeSchool} canViewAllSchools={canViewAllSchools} />} />
            )}
            {canViewAttendance && (
              <Route path="/attendance" element={
                <Attendance
                  schoolId={activeSchool}
                  boothId={userBoothId}
                  isTeacher={isTeacher}
                  canViewAllSchools={canViewAllSchools}
                />
              } />
            )}
            {hasAdminAccess && <Route path="/admin" element={<AdminPanel schoolId={activeSchool} userRole={userRole} isSuperuser={isSuperuser} isSupport={isSupport} />} />}
          </Routes>
        </main>

        {/* FOOTER */}
        <footer style={styles.footer}>
          <span>Joey Booth Platform</span>
          <span style={{ color: '#cbd5e0' }}>|</span>
          <span>FERPA Compliant</span>
          <span style={{ color: '#cbd5e0' }}>|</span>
          <span style={{ color: '#68d391' }}>All Systems Operational</span>
        </footer>
      </div>
    </Router>
  );
}

// Login page with gradient background and password requirements
function LoginPage() {
  const [password, setPassword] = useState('');
  const [showRequirements, setShowRequirements] = useState(false);

  // Track password input changes via DOM events
  useEffect(() => {
    const handlePasswordChange = (e) => {
      const target = e.target;
      // Check if this is a password field (by name or type)
      if (target.name === 'password' || (target.type === 'password' && target.name !== 'confirm_password')) {
        setPassword(target.value);
        setShowRequirements(true);
      }
    };

    const handleFocus = (e) => {
      const target = e.target;
      if (target.name === 'password' || (target.type === 'password' && target.name !== 'confirm_password')) {
        setShowRequirements(true);
      }
    };

    document.addEventListener('input', handlePasswordChange);
    document.addEventListener('focusin', handleFocus);

    return () => {
      document.removeEventListener('input', handlePasswordChange);
      document.removeEventListener('focusin', handleFocus);
    };
  }, []);

  return (
    <div style={authContainerStyles.wrapper}>
      <div style={authContainerStyles.background}></div>
      <div style={{ position: 'relative', zIndex: 1 }}>
        <Authenticator
          formFields={formFields}
          components={{
            Header: LoginHeader,
            Footer: () => (
              <>
                {showRequirements && <PasswordRequirements password={password} />}
                <LoginFooter />
              </>
            ),
          }}
        />
      </div>
    </div>
  );
}

// Main app router that checks auth status
function AppRouter() {
  const { authStatus, user, signOut } = useAuthenticator((context) => [
    context.authStatus,
    context.user,
    context.signOut
  ]);

  if (authStatus === 'configuring') {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Loading...</div>;
  }

  if (authStatus !== 'authenticated') {
    return <LoginPage />;
  }

  return <AppContent signOut={signOut} user={user} />;
}

function App() {
  return (
    <ThemeProvider theme={authTheme}>
      <Authenticator.Provider>
        <AppRouter />
      </Authenticator.Provider>
    </ThemeProvider>
  );
}

const authContainerStyles = {
  wrapper: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    position: 'relative',
  },
  background: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.05'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
  },
};

const styles = {
  nav: {
    background: '#ffffff',
    borderBottom: '1px solid #e2e8f0',
    padding: '12px 30px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
  },
  logoSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  logoBox: {
    width: '40px',
    height: '40px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'white',
    fontWeight: 'bold',
    fontSize: '14px',
  },
  logoText: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#1a202c',
    lineHeight: 1.2,
  },
  logoSubtext: {
    fontSize: '11px',
    color: '#718096',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  links: {
    display: 'flex',
    gap: '8px',
  },
  link: {
    textDecoration: 'none',
    color: '#4a5568',
    fontWeight: '500',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '14px',
    padding: '8px 14px',
    borderRadius: '8px',
    transition: 'all 0.2s',
  },
  attendanceLink: {
    textDecoration: 'none',
    color: 'white',
    fontWeight: '500',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '14px',
    padding: '8px 14px',
    borderRadius: '8px',
    background: 'linear-gradient(135deg, #38a169 0%, #2f855a 100%)',
    transition: 'all 0.2s',
  },
  adminLink: {
    textDecoration: 'none',
    color: 'white',
    fontWeight: '500',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '14px',
    padding: '8px 14px',
    borderRadius: '8px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    transition: 'all 0.2s',
  },
  rightSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
  },
  schoolSelector: {
    position: 'relative',
  },
  schoolBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '8px 14px',
    background: '#fef3c7',
    border: '1px solid #f59e0b',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '500',
    color: '#92400e',
  },
  dropdown: {
    position: 'absolute',
    top: '100%',
    right: 0,
    marginTop: '4px',
    background: 'white',
    border: '1px solid #e2e8f0',
    borderRadius: '8px',
    boxShadow: '0 10px 40px rgba(0,0,0,0.15)',
    minWidth: '200px',
    zIndex: 1000,
    maxHeight: '300px',
    overflowY: 'auto',
  },
  dropdownItem: {
    padding: '10px 16px',
    cursor: 'pointer',
    fontSize: '13px',
    borderBottom: '1px solid #f1f5f9',
    transition: 'background 0.2s',
  },
  badge: {
    fontSize: '11px',
    background: '#e2e8f0',
    color: '#4a5568',
    padding: '4px 10px',
    borderRadius: '12px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    fontWeight: '600',
  },
  userInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  userName: {
    fontSize: '14px',
    color: '#4a5568',
    fontWeight: '500',
  },
  roleBadge: {
    fontSize: '10px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    color: 'white',
    padding: '2px 8px',
    borderRadius: '10px',
    fontWeight: '600',
    letterSpacing: '0.5px',
  },
  signOutBtn: {
    background: '#fed7d7',
    color: '#c53030',
    border: '1px solid #fc8181',
    padding: '8px 16px',
    borderRadius: '8px',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: '500',
    transition: 'all 0.2s',
  },
  footer: {
    background: '#1a202c',
    color: '#a0aec0',
    padding: '16px 30px',
    display: 'flex',
    justifyContent: 'center',
    gap: '16px',
    fontSize: '13px',
  },
};

export default App;
