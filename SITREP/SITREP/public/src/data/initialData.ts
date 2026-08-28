import { Player, Submission, AuditLog } from '../types';

export const INITIAL_PLAYERS: Player[] = [
  {
    id: 'p-1',
    xnId: 'XN-001',
    username: 'alpha_player',
    email: 'alpha@xn-academy.gg',
    displayName: 'Alpha Player',
    ign: 'ALPHA',
    role: 'Rusher',
    country: 'United Kingdom',
    bio: 'Lead Vanguard Rusher for XN Academy. Dedicated competitive entry fragger and tournament veteran.',
    currentRank: 'S',
    peakRank: 'S',
    totalXp: 1640,
    academyStatus: 'Elite Operative',
    verificationStatus: 'Official Vanguard',
    joinedAt: '2025-11-12T10:00:00Z',
    lifetimeStats: {
      kills: 142,
      wins: 38,
      matches: 50,
      kd: 3.45,
      winRate: 76.0,
      hs: 42.5
    }
  },
  {
    id: 'p-2',
    xnId: 'XN-002',
    username: 'bravo_sniper',
    email: 'bravo@xn-academy.gg',
    displayName: 'Bravo Sniper',
    ign: 'BRAVO',
    role: 'Sniper',
    country: 'United States',
    bio: 'Long-range specialist and precision marksman. Ranked #1 in seasonal headshot accuracy.',
    currentRank: 'A',
    peakRank: 'A',
    totalXp: 1180,
    academyStatus: 'Senior Specialist',
    verificationStatus: 'Verified',
    joinedAt: '2025-12-04T14:30:00Z',
    lifetimeStats: {
      kills: 95,
      wins: 28,
      matches: 42,
      kd: 2.85,
      winRate: 66.7,
      hs: 58.2
    }
  },
  {
    id: 'p-3',
    xnId: 'XN-027',
    username: 'phantom_igl',
    email: 'phantom@xn-academy.gg',
    displayName: 'Phantom IGL',
    ign: 'PHANTOM',
    role: 'IGL',
    country: 'Sweden',
    bio: 'Tactical shotcaller and strategy architect. Macro rotation master and objective commander.',
    currentRank: 'B',
    peakRank: 'B',
    totalXp: 840,
    academyStatus: 'Member',
    verificationStatus: 'Verified',
    joinedAt: '2026-01-15T09:15:00Z',
    lifetimeStats: {
      kills: 68,
      wins: 21,
      matches: 35,
      kd: 2.60,
      winRate: 60.0,
      hs: 34.0
    }
  },
  {
    id: 'p-4',
    xnId: 'XN-014',
    username: 'valkyrie_support',
    email: 'valkyrie@xn-academy.gg',
    displayName: 'Valkyrie Support',
    ign: 'VALKYRIE',
    role: 'Support',
    country: 'Germany',
    bio: 'Support specialist, utility provider, and anchor defensive fortress for Academy Squad 3.',
    currentRank: 'B',
    peakRank: 'B',
    totalXp: 780,
    academyStatus: 'Member',
    verificationStatus: 'Verified',
    joinedAt: '2026-02-01T16:45:00Z',
    lifetimeStats: {
      kills: 52,
      wins: 19,
      matches: 30,
      kd: 2.15,
      winRate: 63.3,
      hs: 29.5
    }
  },
  {
    id: 'p-5',
    xnId: 'XN-009',
    username: 'reaper_fragger',
    email: 'reaper@xn-academy.gg',
    displayName: 'Reaper Fragger',
    ign: 'REAPER',
    role: 'Fragger',
    country: 'Canada',
    bio: 'Hyper-aggressive duelist known for high-risk clutch plays and clutch round conversions.',
    currentRank: 'C',
    peakRank: 'C',
    totalXp: 590,
    academyStatus: 'Member',
    verificationStatus: 'Verified',
    joinedAt: '2026-02-10T11:20:00Z',
    lifetimeStats: {
      kills: 74,
      wins: 14,
      matches: 25,
      kd: 3.10,
      winRate: 56.0,
      hs: 48.0
    }
  },
  {
    id: 'p-6',
    xnId: 'XN-042',
    username: 'cyber_ghost',
    email: 'cyber@xn-academy.gg',
    displayName: 'Cyber Ghost',
    ign: 'CYBER',
    role: 'Flex',
    country: 'Japan',
    bio: 'Versatile hybrid player able to slot into rusher or anchor roles across any competitive map.',
    currentRank: 'D',
    peakRank: 'D',
    totalXp: 340,
    academyStatus: 'Cadet',
    verificationStatus: 'Verified',
    joinedAt: '2026-02-20T08:00:00Z',
    lifetimeStats: {
      kills: 38,
      wins: 8,
      matches: 18,
      kd: 1.85,
      winRate: 44.4,
      hs: 28.0
    }
  },
  {
    id: 'p-7',
    xnId: 'XN-088',
    username: 'apex_nova',
    email: 'nova@xn-academy.gg',
    displayName: 'Apex Nova',
    ign: 'NOVA',
    role: 'Rusher',
    country: 'France',
    bio: 'New recruit striving through the Academy ranks. Rapid reflex training and scrim participant.',
    currentRank: 'E',
    peakRank: 'E',
    totalXp: 140,
    academyStatus: 'Cadet',
    verificationStatus: 'Unverified',
    joinedAt: '2026-02-27T19:00:00Z',
    lifetimeStats: {
      kills: 18,
      wins: 3,
      matches: 10,
      kd: 1.20,
      winRate: 30.0,
      hs: 22.0
    }
  }
];

export const INITIAL_SUBMISSIONS: Submission[] = [
  {
    id: 'sub-9201',
    xnId: 'XN-002',
    playerName: 'Bravo Sniper',
    playerIgn: 'BRAVO',
    createdAt: '2026-08-28T04:15:00Z',
    status: 'pending',
    stats: {
      kills: 15,
      wins: 2,
      matches: 3,
      kd: 3.75,
      winRate: 66.7,
      hs: 60.0
    },
    evidenceUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=800&auto=format&fit=crop',
    fraudFlags: [],
    scoreBreakdown: {
      killsXp: 75,
      winBonus: 50,
      kdBonus: 56,
      hsBonus: 30,
      total: 211
    }
  },
  {
    id: 'sub-9202',
    xnId: 'XN-027',
    playerName: 'Phantom IGL',
    playerIgn: 'PHANTOM',
    createdAt: '2026-08-28T02:40:00Z',
    status: 'pending',
    stats: {
      kills: 12,
      wins: 3,
      matches: 4,
      kd: 3.00,
      winRate: 75.0,
      hs: 33.3
    },
    evidenceUrl: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?q=80&w=800&auto=format&fit=crop',
    fraudFlags: [],
    scoreBreakdown: {
      killsXp: 60,
      winBonus: 75,
      kdBonus: 45,
      hsBonus: 17,
      total: 197
    }
  },
  {
    id: 'sub-9189',
    xnId: 'XN-009',
    playerName: 'Reaper Fragger',
    playerIgn: 'REAPER',
    createdAt: '2026-08-27T18:22:00Z',
    status: 'flagged',
    stats: {
      kills: 35,
      wins: 1,
      matches: 1,
      kd: 35.0,
      winRate: 100.0,
      hs: 95.0
    },
    evidenceUrl: 'https://images.unsplash.com/photo-1538481199705-c710c4e965fc?q=80&w=800&auto=format&fit=crop',
    fraudFlags: ['Extreme K/D Anomaly (>10.0)', 'Abnormal Headshot % (>90%)'],
    scoreBreakdown: {
      killsXp: 175,
      winBonus: 25,
      kdBonus: 525,
      hsBonus: 48,
      total: 773
    }
  },
  {
    id: 'sub-9150',
    xnId: 'XN-001',
    playerName: 'Alpha Player',
    playerIgn: 'ALPHA',
    createdAt: '2026-08-26T21:10:00Z',
    status: 'approved',
    stats: {
      kills: 22,
      wins: 4,
      matches: 5,
      kd: 4.40,
      winRate: 80.0,
      hs: 45.5
    },
    evidenceUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?q=80&w=800&auto=format&fit=crop',
    fraudFlags: [],
    scoreBreakdown: {
      killsXp: 110,
      winBonus: 100,
      kdBonus: 66,
      hsBonus: 23,
      total: 299
    },
    reviewedBy: 'Admin_Vanguard',
    reviewedAt: '2026-08-26T22:00:00Z'
  }
];

export const INITIAL_AUDIT_LOGS: AuditLog[] = [
  {
    id: 'log-101',
    action: 'SUBMISSION_APPROVED',
    timestamp: '2026-08-26T22:00:00Z',
    actorType: 'admin',
    details: 'SUB-9150 (Alpha Player) approved. +299 XP awarded.'
  },
  {
    id: 'log-102',
    action: 'FRAUD_FLAG_TRIGGERED',
    timestamp: '2026-08-27T18:22:00Z',
    actorType: 'system',
    details: 'SUB-9189 flagged by automated heuristics: High K/D & HS ratio.'
  },
  {
    id: 'log-103',
    action: 'RANK_PROMOTION',
    timestamp: '2026-08-26T22:00:05Z',
    actorType: 'system',
    details: 'Player XN-001 promoted to S-RANK ASCENDANT.'
  }
];
