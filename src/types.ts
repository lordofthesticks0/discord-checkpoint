export interface CheckpointData {
  period: {
    start: string;
    end: string;
    year_label: string;
    days: number;
  };
  user: {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
  };
  messages: {
    total: number;
    top_pct: number;
    monthly: { month: string; count: number }[];
    top_group_dm: {
      name: string | null;
      messages: number;
      voice_minutes: number;
    };
  };
  voice: {
    minutes: number;
    hours: number;
    sessions: number;
    muted_pct: number;
    top_pct: number;
  };
  top_server: {
    id: string;
    name: string;
    days: number;
    messages: number;
    voice_minutes: number;
    icon_url: string | null;
    top_pct: number;
  } | null;
  favorite_servers: {
    rank: number;
    id: string;
    name: string;
    days: number;
    messages: number;
    voice_minutes: number;
    icon_url: string | null;
  }[];
  group_dm: {
    id: string;
    name: string;
    icon_url: string | null;
    messages: number;
    voice_minutes: number;
    active_days: number;
    member_count: number;
    attachments: number;
    message_share_pct: number;
    voice_share_pct: number;
  } | null;
  emojis: {
    total: number;
    in_messages: number;
    reactions: number;
    top_pct: number;
    top5: {
      kind: 'unicode' | 'custom';
      char: string;
      name: string;
      count: number;
      image_url: string;
      local_url?: string;
    }[];
  };
  games: {
    unique_count: number;
    top_pct: number;
    top5: {
      id: string;
      name: string;
      sessions: number;
      hours: number;
      steam_id: string | null;
      cover_url: string | null;
      local_cover_url?: string;
    }[];
  };
  sidekick: {
    id: string;
    display_name: string;
    username: string;
    avatar_url: string | null;
    local_avatar_url?: string | null;
    dm_messages: number;
    mentions: number;
    shared_calls: number;
    voice_minutes: number;
    in_top_gdm: boolean;
    score: number;
  } | null;
  squad: {
    id: string;
    display_name: string;
    username: string;
    avatar_url: string | null;
    local_avatar_url?: string | null;
    dm_messages: number;
    mentions: number;
    shared_calls: number;
    voice_minutes: number;
    in_top_gdm: boolean;
    score: number;
  }[];
  normal_distribution_params: Record<string, { mean: number; std: number }>;
  has_activity_data?: boolean;
}
