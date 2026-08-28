import React, { createContext, useContext, useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { 
  Player, 
  Submission, 
  AuditLog, 
  ActiveView, 
  RankTier, 
  SubmissionStats, 
  AdminStats 
} from '../types';
import { INITIAL_PLAYERS, INITIAL_SUBMISSIONS, INITIAL_AUDIT_LOGS } from '../data/initialData';
import { calculateRank, calculateSubmissionScore, RANK_CONFIGS } from '../data/rankConfigs';

interface AppContextType {
  players: Player[];
  submissions: Submission[];
  auditLogs: AuditLog[];
  currentPlayer: Player | null;
  isAdmin: boolean;
  activeView: ActiveView;
  selectedProfileXnId: string | null;
  celebrationRank: RankTier | null;
  showCelebration: boolean;
  toastMessage: { text: string; type: 'success' | 'error' | 'info' } | null;
  adminStats: AdminStats;
  
  // Navigation
  setActiveView: (view: ActiveView) => void;
  viewPlayerProfile: (xnId: string) => void;
  
  // Auth
  loginAsPlayer: (identifier: string) => boolean;
  loginAsAdmin: () => void;
  logout: () => void;
  registerPlayer: (data: {
    username: string;
    email: string;
    displayName: string;
    ign: string;
    role: Player['role'];
    country?: string;
    bio?: string;
  }) => Player;
  updateProfile: (updatedData: Partial<Player>) => void;
  
  // Submissions
  createSubmission: (stats: SubmissionStats, evidenceUrl?: string) => Submission;
  approveSubmission: (submissionId: string) => void;
  flagSubmission: (submissionId: string) => void;
  rejectSubmission: (submissionId: string, reason: string) => void;
  
  // Celebration
  triggerRankCelebration: (rank: RankTier) => void;
  closeCelebration: () => void;
  
  // Toast
  showToast: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEY_PLAYERS = 'xn_academy_players_v1';
const STORAGE_KEY_SUBS = 'xn_academy_submissions_v1';
const STORAGE_KEY_LOGS = 'xn_academy_logs_v1';
const STORAGE_KEY_USER = 'xn_academy_current_user_v1';
const STORAGE_KEY_ADMIN = 'xn_academy_is_admin_v1';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [players, setPlayers] = useState<Player[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_PLAYERS);
    return saved ? JSON.parse(saved) : INITIAL_PLAYERS;
  });

  const [submissions, setSubmissions] = useState<Submission[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_SUBS);
    return saved ? JSON.parse(saved) : INITIAL_SUBMISSIONS;
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_LOGS);
    return saved ? JSON.parse(saved) : INITIAL_AUDIT_LOGS;
  });

  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_USER);
    if (saved) {
      const parsed = JSON.parse(saved);
      // Ensure we fetch freshest state from players list
      const matched = INITIAL_PLAYERS.find(p => p.id === parsed.id || p.xnId === parsed.xnId);
      return matched || parsed;
    }
    // Default to Phantom IGL (B-Rank) so user immediately sees the B-Rank screen & theme
    return INITIAL_PLAYERS.find(p => p.xnId === 'XN-027') || INITIAL_PLAYERS[0];
  });

  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    return localStorage.getItem(STORAGE_KEY_ADMIN) === 'true';
  });

  const [activeView, setActiveView] = useState<ActiveView>('home');
  const [selectedProfileXnId, setSelectedProfileXnId] = useState<string | null>(null);
  const [celebrationRank, setCelebrationRank] = useState<RankTier | null>(null);
  const [showCelebration, setShowCelebration] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Sync state to local storage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_PLAYERS, JSON.stringify(players));
  }, [players]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_SUBS, JSON.stringify(submissions));
  }, [submissions]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_LOGS, JSON.stringify(auditLogs));
  }, [auditLogs]);

  useEffect(() => {
    if (currentPlayer) {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentPlayer));
    } else {
      localStorage.removeItem(STORAGE_KEY_USER);
    }
  }, [currentPlayer]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY_ADMIN, isAdmin ? 'true' : 'false');
  }, [isAdmin]);

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(prev => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const triggerRankCelebration = (rank: RankTier) => {
    setCelebrationRank(rank);
    setShowCelebration(true);
    
    // Trigger confetti fireworks
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#38bdf8', '#f59e0b', '#00f2ff', '#f4a261', '#ffffff']
      });
    } catch {
      // Fallback gracefully
    }
  };

  const closeCelebration = () => {
    setShowCelebration(false);
  };

  const viewPlayerProfile = (xnId: string) => {
    setSelectedProfileXnId(xnId);
    setActiveView('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const loginAsPlayer = (identifier: string): boolean => {
    const clean = identifier.trim().toLowerCase();
    const found = players.find(
      p => p.xnId.toLowerCase() === clean || 
           p.username.toLowerCase() === clean || 
           p.email.toLowerCase() === clean ||
           p.ign.toLowerCase() === clean
    );
    if (found) {
      setCurrentPlayer(found);
      setIsAdmin(false);
      showToast(`Welcome back, Operative ${found.displayName} (${found.xnId})`, 'success');
      return true;
    }
    showToast('Player ID, username or email not recognized', 'error');
    return false;
  };

  const loginAsAdmin = () => {
    setIsAdmin(true);
    showToast('Administrator security clearance granted', 'success');
  };

  const logout = () => {
    setCurrentPlayer(null);
    setIsAdmin(false);
    showToast('Logged out of session', 'info');
    setActiveView('home');
  };

  const registerPlayer = (data: {
    username: string;
    email: string;
    displayName: string;
    ign: string;
    role: Player['role'];
    country?: string;
    bio?: string;
  }): Player => {
    // Generate next unique XN-ID
    const existingNumbers = players.map(p => {
      const match = p.xnId.match(/XN-(\d+)/);
      return match ? parseInt(match[1], 10) : 0;
    });
    const maxNumber = Math.max(0, ...existingNumbers);
    const nextNumber = maxNumber + 1;
    const formattedId = `XN-${nextNumber.toString().padStart(3, '0')}`;

    const newPlayer: Player = {
      id: `p-${Date.now()}`,
      xnId: formattedId,
      username: data.username,
      email: data.email,
      displayName: data.displayName,
      ign: data.ign.toUpperCase(),
      role: data.role,
      country: data.country || 'Global',
      bio: data.bio || 'New Academy operative undergoing verified performance clearance.',
      currentRank: 'E',
      peakRank: 'E',
      totalXp: 50, // Welcome signup bonus
      academyStatus: 'Cadet',
      verificationStatus: 'Verified',
      joinedAt: new Date().toISOString(),
      lifetimeStats: {
        kills: 0,
        wins: 0,
        matches: 0,
        kd: 0.0,
        winRate: 0.0,
        hs: 0.0
      }
    };

    setPlayers(prev => [newPlayer, ...prev]);
    setCurrentPlayer(newPlayer);
    
    // Add audit log
    const log: AuditLog = {
      id: `log-${Date.now()}`,
      action: 'OPERATIVE_REGISTERED',
      timestamp: new Date().toISOString(),
      actorType: 'system',
      details: `New account assigned official permanent identifier: ${formattedId} (${data.displayName})`
    };
    setAuditLogs(prev => [log, ...prev]);
    
    showToast(`Account created! Your permanent ID is ${formattedId}`, 'success');
    return newPlayer;
  };

  const updateProfile = (updatedData: Partial<Player>) => {
    if (!currentPlayer) return;

    const updated = { ...currentPlayer, ...updatedData };
    setCurrentPlayer(updated);
    setPlayers(prev => prev.map(p => (p.id === updated.id ? updated : p)));
    showToast('Profile specifications updated', 'success');
  };

  const createSubmission = (stats: SubmissionStats, evidenceUrl?: string): Submission => {
    const player = currentPlayer || players[0];
    const score = calculateSubmissionScore(stats);
    
    // Fraud checks
    const fraudFlags: string[] = [];
    if (stats.kd > 12.0) fraudFlags.push('Extreme K/D Anomaly (>12.0)');
    if (stats.hs > 85.0) fraudFlags.push('Abnormal Headshot Ratio (>85%)');
    if (stats.winRate > 95 && stats.matches > 5) fraudFlags.push('Unusually High Win Rate (>95%)');

    const newSub: Submission = {
      id: `sub-${Math.floor(1000 + Math.random() * 9000)}`,
      xnId: player.xnId,
      playerName: player.displayName,
      playerIgn: player.ign,
      createdAt: new Date().toISOString(),
      status: fraudFlags.length > 0 ? 'flagged' : 'pending',
      stats,
      evidenceUrl: evidenceUrl || 'https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=800&auto=format&fit=crop',
      fraudFlags,
      scoreBreakdown: score
    };

    setSubmissions(prev => [newSub, ...prev]);

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      action: fraudFlags.length > 0 ? 'SITREP_FLAGGED' : 'SITREP_SUBMITTED',
      timestamp: new Date().toISOString(),
      actorType: 'system',
      details: `${newSub.id} from ${player.displayName} (${player.xnId}) queued for review. ${fraudFlags.length ? `Flags: ${fraudFlags.join(', ')}` : ''}`
    };
    setAuditLogs(prev => [log, ...prev]);

    showToast(`SITREP ${newSub.id} submitted to review queue`, 'success');
    return newSub;
  };

  const approveSubmission = (submissionId: string) => {
    const sub = submissions.find(s => s.id === submissionId);
    if (!sub || sub.status === 'approved') return;

    const awardedXp = sub.scoreBreakdown.total;
    const targetPlayer = players.find(p => p.xnId === sub.xnId);

    // Update submission
    setSubmissions(prev => prev.map(s => 
      s.id === submissionId 
        ? { ...s, status: 'approved', reviewedBy: 'Admin_Lead', reviewedAt: new Date().toISOString() } 
        : s
    ));

    // Update target player stats and XP
    if (targetPlayer) {
      const newTotalXp = targetPlayer.totalXp + awardedXp;
      const oldRank = targetPlayer.currentRank;
      const newRank = calculateRank(newTotalXp);

      const oldStats = targetPlayer.lifetimeStats;
      const totalMatches = oldStats.matches + sub.stats.matches;
      const totalWins = oldStats.wins + sub.stats.wins;
      const totalKills = oldStats.kills + sub.stats.kills;
      const updatedKd = totalMatches > 0 ? parseFloat((totalKills / Math.max(1, totalMatches * 0.8)).toFixed(2)) : sub.stats.kd;
      const updatedWinRate = totalMatches > 0 ? parseFloat(((totalWins / totalMatches) * 100).toFixed(1)) : sub.stats.winRate;
      const updatedHs = parseFloat(((oldStats.hs + sub.stats.hs) / 2).toFixed(1));

      const updatedPlayer: Player = {
        ...targetPlayer,
        totalXp: newTotalXp,
        currentRank: newRank,
        peakRank: (RANK_CONFIGS[newRank].minXp > RANK_CONFIGS[targetPlayer.peakRank].minXp) ? newRank : targetPlayer.peakRank,
        lifetimeStats: {
          kills: totalKills,
          wins: totalWins,
          matches: totalMatches,
          kd: updatedKd,
          winRate: updatedWinRate,
          hs: updatedHs
        }
      };

      setPlayers(prev => prev.map(p => p.xnId === targetPlayer.xnId ? updatedPlayer : p));
      
      if (currentPlayer?.xnId === targetPlayer.xnId) {
        setCurrentPlayer(updatedPlayer);
      }

      // Check for rank up celebration
      if (newRank !== oldRank && RANK_CONFIGS[newRank].minXp > RANK_CONFIGS[oldRank].minXp) {
        triggerRankCelebration(newRank);
      }
    }

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      action: 'SUBMISSION_APPROVED',
      timestamp: new Date().toISOString(),
      actorType: 'admin',
      details: `${sub.id} (${sub.playerName}) approved. +${awardedXp} XP awarded.`
    };
    setAuditLogs(prev => [log, ...prev]);

    showToast(`Submission ${sub.id} Approved (+${awardedXp} XP)`, 'success');
  };

  const flagSubmission = (submissionId: string) => {
    setSubmissions(prev => prev.map(s => 
      s.id === submissionId ? { ...s, status: 'flagged' } : s
    ));

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      action: 'SUBMISSION_FLAGGED',
      timestamp: new Date().toISOString(),
      actorType: 'admin',
      details: `Submission ${submissionId} placed on hold for anti-cheat verification.`
    };
    setAuditLogs(prev => [log, ...prev]);
    showToast(`Submission ${submissionId} marked as FLAGGED`, 'info');
  };

  const rejectSubmission = (submissionId: string, reason: string) => {
    setSubmissions(prev => prev.map(s => 
      s.id === submissionId ? { ...s, status: 'rejected', rejectionReason: reason, reviewedBy: 'Admin_Lead', reviewedAt: new Date().toISOString() } : s
    ));

    const log: AuditLog = {
      id: `log-${Date.now()}`,
      action: 'SUBMISSION_REJECTED',
      timestamp: new Date().toISOString(),
      actorType: 'admin',
      details: `Submission ${submissionId} rejected. Reason: ${reason}`
    };
    setAuditLogs(prev => [log, ...prev]);
    showToast(`Submission ${submissionId} Rejected`, 'error');
  };

  // Compute admin stats
  const adminStats: AdminStats = {
    totalPlayers: players.length,
    activePlayers: players.filter(p => p.lifetimeStats.matches > 0).length,
    pendingSubmissions: submissions.filter(s => s.status === 'pending').length,
    flaggedSubmissions: submissions.filter(s => s.status === 'flagged').length,
    approvedSubmissions: submissions.filter(s => s.status === 'approved').length,
    rejectedSubmissions: submissions.filter(s => s.status === 'rejected').length,
    totalXpAwarded: submissions.filter(s => s.status === 'approved').reduce((acc, s) => acc + s.scoreBreakdown.total, 0)
  };

  return (
    <AppContext.Provider
      value={{
        players,
        submissions,
        auditLogs,
        currentPlayer,
        isAdmin,
        activeView,
        selectedProfileXnId,
        celebrationRank,
        showCelebration,
        toastMessage,
        adminStats,
        setActiveView,
        viewPlayerProfile,
        loginAsPlayer,
        loginAsAdmin,
        logout,
        registerPlayer,
        updateProfile,
        createSubmission,
        approveSubmission,
        flagSubmission,
        rejectSubmission,
        triggerRankCelebration,
        closeCelebration,
        showToast
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
