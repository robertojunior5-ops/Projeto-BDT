export type CheckValue = 'S' | 'N' | 'A' | '';
export type TireColumn = 'DE' | 'DD' | 'TE' | 'TD' | 'ESTEPE';
export type FleetReleaseStatus = 'pendente' | 'liberado' | 'nao_liberado';
export type BulletinStatus = 'rascunho' | 'finalizado';
export type RoadSeverity = 'livre' | 'moderado' | 'critico' | 'desconhecido';
export type UserRole = 'admin' | 'gestor' | 'motorista';

export interface AccountUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt?: string;
}

export interface TireRowDef {
  id: string;
  label: string;
}

export interface ChecklistItemDef {
  id: string;
  label: string;
}

export interface ChecklistSectionDef {
  id: string;
  title: string;
  items: ChecklistItemDef[];
}

export interface CorridorPreset {
  id: string;
  name: string;
  highwayCode: string;
  region: string;
  segment: string;
  lat: number;
  lon: number;
}

export interface WeatherTelemetry {
  temperatureC: number | null;
  precipitationMm: number | null;
  windKmh: number | null;
  visibilityM: number | null;
  weatherLabel: string;
  pavementRisk: 'Seco' | 'Pista Molhada' | 'Visibilidade Reduzida';
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface LiveRoadCondition {
  corridorId: string;
  corridorName: string;
  highwayCode: string;
  region: string;
  segment: string;
  severity: RoadSeverity;
  statusLabel: string;
  estimatedDelay: string;
  averageSpeed: string;
  summary: string;
  incidents: string[];
  weather: WeatherTelemetry;
  updatedAt: string;
}

export interface LiveTrafficResponse {
  regionLabel: string;
  generatedAt: string;
  corridors: LiveRoadCondition[];
  sources: GroundingSource[];
  advisory: string;
}

export interface RouteCheckResponse {
  query: string;
  severity: RoadSeverity;
  statusLabel: string;
  summary: string;
  incidents: string[];
  recommendation: string;
  weather: WeatherTelemetry | null;
  sources: GroundingSource[];
  checkedAt: string;
}

export interface TrafficBulletin {
  id: string;
  ownerId: string;
  bulletinNumber: string;
  date: string;
  status: BulletinStatus;
  plate: string;
  model: string;
  color: string;
  year: string;
  currentKm: number;
  driverName: string;
  sector: string;
  fuelInitial: number;
  fuelFinal: number;
  refueled: boolean;
  refueledLiters: number;
  tires: Record<string, CheckValue>;
  checklist: Record<string, CheckValue>;
  observations: string;
  fleetManagerSignature: string;
  fleetReleased: FleetReleaseStatus;
  notReleasedReason: string;
  residenceAddress: string;
  residenceDepartureTime: string;
  residenceDepartureKm: number;
  companyArrivalTime: string;
  companyArrivalKm: number;
  team: string;
  driverSignature: string;
  additionalObservations: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BulletinTrip {
  id: string;
  ownerId: string;
  bulletinId: string;
  orderIndex: number;
  destination: string;
  serviceOrderNumber: string;
  departureTime: string;
  departureKm: number;
  arrivalTime: string;
  arrivalKm: number;
  serviceExecuted: string;
  nextDepartureTime: string;
  roadConditionSummary: string;
  roadConditionSeverity: RoadSeverity;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoadBookmark {
  id: string;
  ownerId: string;
  corridorName: string;
  highwayCode: string;
  cityRegion: string;
  lat: number;
  lon: number;
  createdAt?: unknown;
}
