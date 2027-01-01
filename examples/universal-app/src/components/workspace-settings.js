/** Only presentation settings are persisted. Treat local storage as untrusted. */
const previous = [
  'speak',
  'face',
  'editor',
  'match',
  'listen',
  'copy',
  'acoustics',
];
const additions = ['monitor', 'instrument', 'broadcast'];
export const DEFAULT_LAYOUT = {
  order: ['speak', ...additions, ...previous.slice(1)],
  compact: false,
  right: false,
  width: 48,
  palette: 'mission',
};

export const PALETTES = ['mission', 'matrix', 'amber', 'glass', 'classic'];

function layoutFor(first, palette, width, right = false) {
  const rest = DEFAULT_LAYOUT.order.filter((id) => !first.includes(id));
  return { order: [...first, ...rest], compact: true, right, width, palette };
}

export const LAYOUTS = {
  studio: DEFAULT_LAYOUT,
  perform: layoutFor(['instrument', 'monitor', 'speak'], 'amber', 42),
  direct: layoutFor(['broadcast', 'speak', 'monitor'], 'matrix', 56),
  inspect: layoutFor(['monitor', 'editor', 'acoustics'], 'glass', 46, true),
};

function permutation(order, ids) {
  return (
    Array.isArray(order) &&
    order.length === ids.length &&
    ids.every((id) => order.includes(id))
  );
}

export function readLayout(value) {
  const order = value?.order;
  const valid = permutation(order, DEFAULT_LAYOUT.order);
  return {
    order: valid
      ? [...order]
      : permutation(order, previous)
        ? [...order, ...additions]
        : [...DEFAULT_LAYOUT.order],
    compact: value?.compact === true,
    right: value?.right === true,
    width:
      Number.isInteger(value?.width) && value.width >= 35 && value.width <= 65
        ? value.width
        : DEFAULT_LAYOUT.width,
    palette: PALETTES.includes(value?.palette)
      ? value.palette
      : DEFAULT_LAYOUT.palette,
  };
}

export function movePanel(layout, id, step) {
  const order = [...layout.order];
  const index = order.indexOf(id);
  const target = index + step;
  if (index < 0 || target < 0 || target >= order.length) {
    return layout;
  }
  order.splice(index, 1);
  order.splice(target, 0, id);
  return { ...layout, order };
}

export const WORKSPACE_LABELS = {
  en: {
    monitor: 'Monitor',
    instrument: 'Instrument',
    broadcast: 'Capture',
    layout: 'Start with a layout',
    studio: 'Studio',
    perform: 'Performance',
    direct: 'Broadcast',
    inspect: 'Analysis',
    palette: 'Appearance',
    mission: 'Mission',
    matrix: 'Matrix',
    amber: 'Amber',
    glass: 'Glass universe',
    classic: 'Classic',
    width: 'Viewer width',
    speak: 'Speak',
    face: 'Portrait',
    editor: 'Head',
    match: 'Fit voice',
    listen: 'Recognise',
    copy: 'Live copy',
    acoustics: 'Acoustics',
    close: 'Close',
    settings: 'Layout',
    compact: 'Compact controls',
    right: 'Viewer on the right',
    reset: 'Reset layout',
    up: 'Move up',
    down: 'Move down',
    navigation: 'Workspace',
    order: 'Panel order',
  },
  ru: {
    monitor: 'Монитор',
    instrument: 'Инструмент',
    broadcast: 'Запись',
    layout: 'Готовые варианты',
    studio: 'Студия',
    perform: 'Исполнение',
    direct: 'Трансляция',
    inspect: 'Анализ',
    palette: 'Оформление',
    mission: 'Миссия',
    matrix: 'Матрица',
    amber: 'Янтарь',
    glass: 'Стеклянная вселенная',
    classic: 'Классика',
    width: 'Ширина модели',
    speak: 'Речь',
    face: 'Портрет',
    editor: 'Голова',
    match: 'Подбор',
    listen: 'Распознать',
    copy: 'Копирование',
    acoustics: 'Акустика',
    close: 'Закрыть',
    settings: 'Вид',
    compact: 'Компактный вид',
    right: 'Модель справа',
    reset: 'Сбросить вид',
    up: 'Выше',
    down: 'Ниже',
    navigation: 'Разделы',
    order: 'Порядок разделов',
  },
};

// Only fixed localised labels and recognised panel IDs enter the LiNo document.
export function navigationSource(layout, labels) {
  const controls = [...layout.order, 'settings'].map(
    (id) => `(${id}: button (label '${labels[id]}') (on press (emit ${id})))`
  );
  return `(workspace: stack ${controls.join(' ')})`;
}
