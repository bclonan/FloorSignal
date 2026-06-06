export const statusTone = {
  active: 'green',
  pending: 'yellow',
  blocked: 'red',
  paused: 'gray',
  paper: 'blue'
} as const;

export const designTokens = {
  colors: {
    navy: '#07111f',
    orange: '#f97316',
    green: '#16a34a',
    yellow: '#eab308',
    red: '#dc2626',
    slate: '#475569',
    surface: '#ffffff'
  },
  radii: {
    card: '8px',
    control: '6px'
  }
};

export const moneyScreenChecklist = [
  'money_status',
  'source_actor',
  'risk_rule',
  'instant_stop'
] as const;
