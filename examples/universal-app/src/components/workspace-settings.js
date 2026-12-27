/** Only presentation settings are persisted. Treat local storage as untrusted. */
export const DEFAULT_LAYOUT = {
  order: ['speak', 'face', 'editor', 'match', 'listen', 'copy', 'acoustics'],
  compact: false,
  right: false,
};

export function readLayout(value) {
  const valid =
    Array.isArray(value?.order) &&
    value.order.length === DEFAULT_LAYOUT.order.length &&
    DEFAULT_LAYOUT.order.every((id) => value.order.includes(id));
  return {
    order: valid ? [...value.order] : [...DEFAULT_LAYOUT.order],
    compact: value?.compact === true,
    right: value?.right === true,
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
