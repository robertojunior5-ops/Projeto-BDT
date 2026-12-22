import type {
  CheckValue,
  ChecklistSectionDef,
  TireColumn,
  TireRowDef,
  TrafficBulletin,
  VehiclePhotoView,
} from '../types';

export const SECTOR_OPTIONS = [
  'INFORMATICA',
  'REFRIGERAÇÃO',
  'DIRETORIA',
  'OUTROS',
] as const;

export const TIRE_COLUMNS: readonly { key: TireColumn; label: string }[] = [
  { key: 'DE', label: 'D.E.' },
  { key: 'DD', label: 'D.D.' },
  { key: 'TE', label: 'T.E.' },
  { key: 'TD', label: 'T.D.' },
  { key: 'ESTEPE', label: 'ESTEPE' },
] as const;

export const TIRE_ROWS: readonly TireRowDef[] = [
  { id: 'calibragem', label: 'Calibragem (OK)' },
  { id: 'desgaste-twi', label: 'Desgaste (TWI)' },
  { id: 'estado-geral', label: 'Estado geral' },
  { id: 'porcas-parafusos', label: 'Porcas / Parafusos' },
] as const;

export const VEHICLE_PHOTO_VIEWS: readonly {
  key: VehiclePhotoView;
  label: string;
  description: string;
}[] = [
  {
    key: 'frente',
    label: 'Frente',
    description: 'Foto frontal completa do veículo.',
  },
  {
    key: 'lateralEsquerda',
    label: 'Lateral esquerda',
    description: 'Foto completa do lado esquerdo do veículo.',
  },
  {
    key: 'lateralDireita',
    label: 'Lateral direita',
    description: 'Foto completa do lado direito do veículo.',
  },
  {
    key: 'traseira',
    label: 'Traseira',
    description: 'Foto traseira completa do veículo.',
  },
] as const;

export const CHECKLIST_SECTIONS: readonly ChecklistSectionDef[] = [
  {
    id: 'lataria-vidros-rodas',
    title: 'Lataria / Vidros / Rodas de liga',
    items: [
      { id: 'para-choques-dianteiro', label: 'Para-choques dianteiro' },
      { id: 'para-choques-traseiro', label: 'Para-choques traseiro' },
      { id: 'portas', label: 'Portas (dianteiras e traseiras)' },
      { id: 'capo', label: 'Capô' },
      { id: 'teto', label: 'Teto' },
      { id: 'vidros-retrovisores', label: 'Vidros e retrovisores' },
      { id: 'rodas-liga-calotas', label: 'Rodas de liga / Calotas' },
      { id: 'riscos-amassados-trincas', label: 'Riscos / Amassados / Trincas' },
    ],
  },
  {
    id: 'fluidos',
    title: 'Fluídos',
    items: [
      { id: 'oleo-motor', label: 'Óleo do motor' },
      { id: 'agua-radiador', label: 'Água do radiador' },
      { id: 'fluido-freio', label: 'Fluido de freio' },
      { id: 'fluido-direcao-hidraulica', label: 'Fluido de direção hidráulica' },
      { id: 'agua-limpador-para-brisa', label: 'Água do limpador de para-brisa' },
      { id: 'combustivel-autonomia', label: 'Combustível (autonomia suficiente)' },
    ],
  },
  {
    id: 'iluminacao-sinalizacao',
    title: 'Iluminação e sinalização',
    items: [
      { id: 'farol-alto', label: 'Farol alto' },
      { id: 'farol-baixo', label: 'Farol baixo' },
      { id: 'luzes-posicao', label: 'Luzes de posição (lanternas)' },
      { id: 'setas-dianteiras', label: 'Setas dianteiras' },
      { id: 'setas-traseiras', label: 'Setas traseiras' },
      { id: 'pisca-alerta', label: 'Pisca-alerta' },
      { id: 'luzes-freio-stop', label: 'Luzes de freio (stop)' },
      { id: 'luz-re', label: 'Luz de ré' },
    ],
  },
  {
    id: 'freios-suspensao',
    title: 'Freios e suspensão',
    items: [
      { id: 'freio-servico', label: 'Freio de serviço (pedal firme)' },
      { id: 'freio-mao', label: 'Freio de mão (acionamento)' },
      { id: 'sem-ruidos-anormais', label: 'Sem ruídos anormais' },
      { id: 'suspensao-sem-vazamentos', label: 'Suspensão (sem vazamentos)' },
    ],
  },
  {
    id: 'itens-internos',
    title: 'Itens internos',
    items: [
      { id: 'ar-condicionado', label: 'Ar-condicionado' },
      { id: 'travas-eletricas', label: 'Travas elétricas' },
      { id: 'vidros-eletricos', label: 'Vidros elétricos' },
      { id: 'espelhos-retrovisores', label: 'Espelhos retrovisores' },
      { id: 'limpeza-interna', label: 'Limpeza interna' },
    ],
  },
  {
    id: 'painel-funcionamento',
    title: 'Painel e funcionamento',
    items: [
      {
        id: 'luzes-advertencia',
        label: 'Luzes de advertência (injeção, óleo, freio, bateria, ABS, airbag)',
      },
      { id: 'nivel-combustivel-painel', label: 'Nível de combustível' },
      { id: 'temperatura-motor', label: 'Temperatura do motor' },
      { id: 'hodometro', label: 'Hodômetro (funcionamento)' },
    ],
  },
  {
    id: 'geral',
    title: 'Itens de verificação geral',
    items: [
      { id: 'fluido-arrefecimento', label: 'Fluido de arrefecimento' },
      { id: 'fluido-freio-pastilhas', label: 'Fluido de freio e pastilhas de freio' },
      { id: 'direcao-hidraulica-geral', label: 'Fluido de direção hidráulica' },
      { id: 'escapamento', label: 'Escapamento' },
      { id: 'bateria', label: 'Bateria (controle visual)' },
      { id: 'extintor-incendio', label: 'Extintor de incêndio' },
      { id: 'palhetas-dianteiras', label: 'Palhetas dianteiras' },
      { id: 'farois-dianteiros-piscas', label: 'Faróis dianteiros / Piscas' },
      { id: 'lanternas-traseiras-piscas', label: 'Lanternas traseiras / Piscas' },
      { id: 'luz-freio-stop-geral', label: 'Luz de freio (stop)' },
      { id: 'luz-re-geral', label: 'Luz de ré' },
      { id: 'limpador-para-brisa', label: 'Limpador do para-brisa' },
      { id: 'buzina', label: 'Buzina' },
      { id: 'cintos-seguranca', label: 'Cintos de segurança (todos)' },
      { id: 'triangulo-sinalizacao', label: 'Triângulo de sinalização' },
      { id: 'macaco', label: 'Macaco' },
      { id: 'chave-roda', label: 'Chave de roda' },
      { id: 'estepe-calibragem-estado', label: 'Estepe (calibragem e estado)' },
      { id: 'manual-veiculo', label: 'Manual do veículo' },
      { id: 'documento-veiculo-crlv', label: 'Documento do veículo (CRLV)' },
      { id: 'cartao-combustivel-pedagio', label: 'Cartão de combustível / Pedágio' },
      {
        id: 'cnh-motorista',
        label: 'CNH do motorista (válida e categoria correta)',
      },
    ],
  },
] as const;

function emptyCheckMap(keys: readonly string[]): Record<string, CheckValue> {
  return Object.fromEntries(keys.map((key) => [key, '' as CheckValue]));
}

function todayInSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function createEmptyBulletin(
  ownerId: string,
  driverName = ''
): Omit<TrafficBulletin, 'id'> {
  return {
    ownerId,
    bulletinNumber: '',
    date: todayInSaoPaulo(),
    status: 'rascunho',
    plate: '',
    model: '',
    color: '',
    year: '',
    currentKm: 0,
    driverName,
    sector: '',
    fuelInitial: 50,
    fuelFinal: 50,
    refueled: false,
    refueledLiters: 0,
    tires: emptyCheckMap(
      TIRE_ROWS.flatMap((row) => TIRE_COLUMNS.map((column) => `${row.id}_${column.key}`))
    ),
    checklist: emptyCheckMap(
      CHECKLIST_SECTIONS.flatMap((section) => section.items.map((item) => item.id))
    ),
    vehiclePhotos: {
      frente: '',
      lateralEsquerda: '',
      lateralDireita: '',
      traseira: '',
    },
    observations: '',
    fleetManagerSignature: '',
    fleetReleased: 'pendente',
    notReleasedReason: '',
    residenceAddress: '',
    residenceDepartureTime: '',
    residenceDepartureKm: 0,
    companyArrivalTime: '',
    companyArrivalKm: 0,
    team: '',
    driverSignature: '',
    additionalObservations: '',
  };
}
