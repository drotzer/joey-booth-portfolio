import React, { useEffect, useState } from 'react';
// APIs to talk to AWS
import { fetchAuthSession } from 'aws-amplify/auth';
import { get, post } from 'aws-amplify/api'; // <--- Added 'post'

const Dashboard = () => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchReports();
  }, []);

  // --- 1. THE NEW "CHECK IN" FUNCTION ---
  const handleCheckIn = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();
      
      if (!token) return alert("Please log in first!");

      console.log("🚀 Sending Check-In...");
      
      // POST to /emotion
      await post({
        apiName: 'JoeyAPI',
        path: '/emotion', 
        options: {
          headers: { Authorization: token },
          body: {
            booth_id: "Kiosk_Web_01",
            timestamp: Math.floor(Date.now() / 1000).toString(), // Seconds
            emotion: "HAPPY",
            details: "Button pressed from React Dashboard"
          }
        }
      }).response;

      alert("✅ Check-in Sent! Refreshing...");
      
      // Wait 1 second for DynamoDB to update, then refresh list
      setTimeout(fetchReports, 1000);

    } catch (e) {
      console.error("Check-in failed:", e);
      alert("❌ Check-in failed. See console.");
    }
  };

  // --- 2. THE EXISTING FETCH FUNCTION ---
  const fetchReports = async () => {
    try {
      const session = await fetchAuthSession();
      const token = session.tokens?.idToken?.toString();

      if (!token) {
        console.error("No auth token found");
        return;
      }

      const restOperation = get({ 
        apiName: 'JoeyAPI',
        path: '/reports', 
        options: {
          headers: { Authorization: token }
        }
      });
      
      const { body } = await restOperation.response;
      const data = await body.json();

      console.log("🔥 Raw Data:", data);

      const formattedData = (data || []).map(item => ({
        filename: item.booth_id || "Unknown Booth", 
        date: item.timestamp ? parseFloat(item.timestamp) * 1000 : Date.now(),
        summary: item.summary || "Processing..."
      }));

      // Sort by newest first
      formattedData.sort((a, b) => b.date - a.date);

      setReports(formattedData);
    } catch (error) {
      console.error("Error fetching reports:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <h3>Loading student data...</h3>;

  return (
    <div>
      {/* HEADER WITH BUTTON */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <h2>Recent Check-Ins</h2>
        <button onClick={handleCheckIn} style={styles.button}>
          🔴 Simulate Check-In
        </button>
      </div>

      {reports.length === 0 ? (
        <p>No reports found. Press the button above!</p>
      ) : (
        <div style={styles.grid}>
          {reports.map((report, index) => (
            <div key={index} style={styles.card}>
              <div style={styles.cardHeader}>
                <strong>{report.filename}</strong>
                <small>{new Date(report.date).toLocaleString()}</small>
              </div>
              <p>{report.summary}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const styles = {
  grid: { display: 'grid', gap: '15px' },
  card: { border: '1px solid #ccc', borderRadius: '8px', padding: '15px', background: '#f9f9f9' },
  cardHeader: { display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontWeight: 'bold' },
  button: { 
    backgroundColor: '#d9534f', color: 'white', border: 'none', padding: '10px 20px', 
    borderRadius: '5px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' 
  }
};

export default Dashboard;