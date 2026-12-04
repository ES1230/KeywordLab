export type Related = {
  keyword: string; pc: number | null; mobile: number | null; total: number | null;
  adCompetition: string; relevance: number; blogTotal?: number | null;
};
export type TrendPoint = {label: string; value: number};
export type DetailStatus = 'pending' | 'ready' | 'partial';
export type SearchResult = {
  keyword: string;
  summary: {
    pc: number | null; mobile: number | null; total: number | null;
    blogTotal: number | null; cafeTotal: number | null;
    recentCount: number | null; recentCapped: boolean;
    recentScanned: number; recentLimit: number;
    adCompetition: string; recentRatio: number | null;
  };
  related: Related[];
  posts: {title: string; link: string; description: string; postdate: string}[];
  trend: {monthly: TrendPoint[]; weekday: TrendPoint[]; error?: string};
  detailStatus?: DetailStatus;
  detailMode?: 'quick' | 'deep';
  searchedAt: string;
  warnings: string[];
  cache?: {basicHit: boolean; basicCachedAt?: string; detailHit?: boolean};
};
export type DetailResult = {
  recent: {count: number; scanned: number; capped: boolean; limit: number} | null;
  trend: SearchResult['trend'];
  status: 'ready' | 'partial';
  mode: 'quick' | 'deep';
  warnings: string[];
};
