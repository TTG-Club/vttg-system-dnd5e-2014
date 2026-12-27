/**
 * Разметка описаний сайта TTG Club (`{@b …}`, `{@spell … | url:…}`, `{@table …}`)
 * в HTML, каким описаны остальные записи компендиума 2014.
 *
 * Правила те же, что у сайта: незнакомая марка отдаёт своё содержимое текстом,
 * незакрытая остаётся как есть. Броски остаются марками `{@roll …}` — по ним VTTG
 * рисует кнопку.
 */

/** Глубина вложенности, дальше которой марки считаются текстом */
const MAX_DEPTH = 7;

/** Марки сайта: сокращение → вид */
const MARKER_TYPES = new Map([
  ['b', 'strong'],
  ['bold', 'strong'],
  ['i', 'em'],
  ['italic', 'em'],
  ['u', 'u'],
  ['underline', 'u'],
  ['s', 's'],
  ['strikethrough', 's'],
  ['sup', 'sup'],
  ['superscript', 'sup'],
  ['sub', 'sub'],
  ['subscript', 'sub'],
  ['mark', 'mark'],
  ['highlight', 'mark'],
  ['br', 'break'],
  ['break', 'break'],
  ['a', 'link'],
  ['link', 'link'],
  ['roll', 'roll'],
  ['dice', 'roll'],
  ['h', 'heading'],
  ['heading', 'heading'],
  ['p', 'paragraph'],
  ['paragraph', 'paragraph'],
  ['q', 'quote'],
  ['quote', 'quote'],
  ['blockquote', 'quote'],
  ['separator', 'separator'],
  ['list', 'list'],
  ['li', 'li'],
  ['listitem', 'li'],
  ['table', 'table'],
  ['tr', 'tr'],
  ['th', 'th'],
  ['td', 'td'],
  ['caption', 'caption'],
  ['spell', 'spell'],
  ['creature', 'creature'],
  ['bestiary', 'creature'],
  ['magicitem', 'magicItem'],
  ['magic-item', 'magicItem'],
  ['item', 'item'],
  ['feat', 'feat'],
  ['class', 'class'],
  ['race', 'species'],
  ['species', 'species'],
  ['background', 'background'],
  ['glossary', 'glossary'],
]);

/** Марки, которые становятся одноимённым тегом */
const TAG_TYPES = new Set(['strong', 'em', 'u', 's', 'sup', 'sub', 'mark']);

/** Марки, которые прерывают абзац */
const BLOCK_TYPES = new Set([
  'heading',
  'paragraph',
  'quote',
  'separator',
  'list',
  'table',
]);

/** Разделы сайта, в которых лежат страницы марок-ссылок */
const LINK_PATHS = new Map([
  ['spell', '/spells/'],
  ['creature', '/bestiary/'],
  ['magicItem', '/items/magic/'],
  ['item', '/items/'],
  ['feat', '/traits/'],
  ['class', '/classes/'],
  ['species', '/races/'],
  ['background', '/backgrounds/'],
  ['glossary', '/screens/'],
]);

/** Адреса, которые можно отдавать ссылкой */
const SAFE_URL = /^(?:\/(?![/\\])|https?:\/\/)/i;

/** Формула, которую бросает VTTG: кубики и, может быть, одна добавка */
const ROLL_FORMULA = /^\d*к\d+(?:[+-]\d+)?$/;

/** Выравнивания, которые понимает VTTG */
const ALIGNMENTS = new Set(['left', 'center', 'right']);

/** Самый крупный заголовок описания — третьего уровня, как у остальных записей */
const HEADING_SHIFT = 2;

/** Самый мелкий уровень заголовка марки */
const MAX_HEADING_LEVEL = 4;

/**
 * Находит скобку, закрывающую марку.
 *
 * @param source - текст с разметкой
 * @param start - где марка начинается
 * @returns позиция скобки либо `-1`, если марка не закрыта
 */
function findClosingBrace(source, start) {
  let depth = 0;

  for (let index = start; index < source.length; index += 1) {
    if (source.startsWith('{@', index)) {
      depth += 1;
      index += 1;
    } else if (source[index] === '}') {
      depth -= 1;

      if (depth === 0) {
        return index;
      }
    }
  }

  return -1;
}

/**
 * Делит содержимое марки по `|`, не заглядывая во вложенные марки.
 *
 * @param body - содержимое марки
 * @returns части: текст и атрибуты
 */
function splitByPipes(body) {
  const parts = [];

  let depth = 0;
  let from = 0;

  for (let index = 0; index < body.length; index += 1) {
    if (body.startsWith('{@', index)) {
      depth += 1;
      index += 1;
    } else if (body[index] === '}' && depth > 0) {
      depth -= 1;
    } else if (body[index] === '|' && depth === 0) {
      parts.push(body.slice(from, index));
      from = index + 1;
    }
  }

  parts.push(body.slice(from));

  return parts;
}

/**
 * Разбирает одну марку.
 *
 * @param inner - текст марки без `{@` и `}`
 * @param depth - глубина вложенности
 * @returns узел дерева
 */
function parseMarker(inner, depth) {
  const space = inner.search(/\s/);
  const name = space < 0 ? inner : inner.slice(0, space);
  const body = space < 0 ? '' : inner.slice(space + 1);
  const [text, ...attributeParts] = splitByPipes(body);

  const attributes = attributeParts.map((part) => {
    const colon = part.indexOf(':');

    return colon > 0
      ? [part.slice(0, colon).trim(), part.slice(colon + 1).trim()]
      : null;
  });

  // `|` без «ключ:значение» — часть текста, а не атрибут
  const hasAttributes = attributes.length > 0 && !attributes.includes(null);
  const content = hasAttributes ? text.trimEnd() : body;

  return {
    type: MARKER_TYPES.get(name.toLowerCase()) ?? 'unknown',
    attributes: hasAttributes ? Object.fromEntries(attributes) : {},
    children: parseSiteMarkup(content, depth + 1),
  };
}

/**
 * Разбирает разметку сайта в дерево узлов.
 *
 * @param source - текст с разметкой
 * @param depth - глубина вложенности
 * @returns узлы: `{ text }` либо `{ type, attributes, children }`
 */
export function parseSiteMarkup(source, depth = 0) {
  const nodes = [];

  let position = 0;

  while (position < source.length) {
    const start = depth < MAX_DEPTH ? source.indexOf('{@', position) : -1;
    const end = start >= 0 ? findClosingBrace(source, start) : -1;

    if (end < 0) {
      nodes.push({ text: source.slice(position) });

      break;
    }

    if (start > position) {
      nodes.push({ text: source.slice(position, start) });
    }

    nodes.push(parseMarker(source.slice(start + 2, end), depth));
    position = end + 1;
  }

  return nodes;
}

/**
 * Текст узлов без разметки.
 *
 * @param nodes - узлы дерева
 * @returns простой текст; у броска — его подпись
 */
function nodesToText(nodes) {
  return nodes
    .map((node) => {
      if (node.text !== undefined) {
        return node.text;
      }

      if (node.type === 'break') {
        return ' ';
      }

      return node.type === 'roll' && node.attributes.text
        ? node.attributes.text
        : nodesToText(node.children);
    })
    .join('');
}

/**
 * Убирает из текста лишние и неразрывные пробелы и переносы.
 *
 * @param text - исходный текст
 * @returns текст в одну строку
 */
function collapseSpaces(text) {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Описание сайта простым текстом.
 *
 * @param blocks - абзацы описания
 * @returns текст без разметки в одну строку
 */
export function siteMarkupToText(blocks) {
  return collapseSpaces(
    (blocks ?? [])
      .map((block) => nodesToText(parseSiteMarkup(block)))
      .join(' '),
  );
}

/**
 * Экранирует текст для HTML.
 *
 * @param text - исходный текст
 * @returns безопасный текст
 */
function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Приводит запись броска к формуле VTTG: русская «к», без пробелов.
 *
 * @param text - формула из описания
 * @returns формула либо `undefined`, если VTTG её не бросит
 */
function toRollFormula(text) {
  const formula = text
    .replace(/\s+/g, '')
    .replace(/[dkд]/gi, 'к')
    .replaceAll('−', '-')
    .replaceAll('–', '-');

  return ROLL_FORMULA.test(formula) ? formula : undefined;
}

/**
 * Рисует марку броска. Недописанную формулу («1к», «1к6 * 10») VTTG не бросит —
 * остаётся её текст.
 *
 * @param node - узел броска
 * @returns марка `{@roll …}` либо текст
 */
function renderRoll(node) {
  const written = nodesToText(node.children).trim();
  const label = node.attributes.text ?? written;
  const formula = toRollFormula(written) ?? toRollFormula(label);

  if (!formula) {
    return escapeHtml(label);
  }

  return label === formula
    ? `{@roll ${formula}}`
    : `{@roll ${formula}|text:${escapeHtml(label)}}`;
}

/**
 * Рисует ссылку на страницу сайта.
 *
 * @param node - узел ссылки
 * @param origin - адрес сайта
 * @returns якорь либо просто текст, если адрес не годится
 */
function renderLink(node, origin) {
  const text = renderInline(node.children, origin);
  const written = node.attributes.url?.trim();

  if (!written) {
    return text;
  }

  const url =
    node.type === 'link' ? written : `${LINK_PATHS.get(node.type)}${written}`;

  if (!SAFE_URL.test(url)) {
    return text;
  }

  const address = url.startsWith('/') ? `${origin}${url}` : url;

  return `<a href="${escapeHtml(address)}">${text}</a>`;
}

/**
 * Рисует узлы внутри абзаца.
 *
 * @param nodes - узлы дерева
 * @param origin - адрес сайта
 * @returns HTML
 */
function renderInline(nodes, origin) {
  return nodes
    .map((node) => {
      if (node.text !== undefined) {
        return escapeHtml(node.text.replace(/\s+/g, ' '));
      }

      if (TAG_TYPES.has(node.type)) {
        return `<${node.type}>${renderInline(node.children, origin)}</${node.type}>`;
      }

      if (node.type === 'break') {
        return '<br>';
      }

      if (node.type === 'roll') {
        return renderRoll(node);
      }

      if (node.type === 'link' || LINK_PATHS.has(node.type)) {
        return renderLink(node, origin);
      }

      return BLOCK_TYPES.has(node.type)
        ? renderBlock(node, origin)
        : renderInline(node.children, origin);
    })
    .join('');
}

/**
 * Атрибут выравнивания.
 *
 * @param node - узел с возможным `align`
 * @returns атрибут `style` с ведущим пробелом либо пустая строка
 */
function renderAlignment(node) {
  const { align } = node.attributes;

  return ALIGNMENTS.has(align) ? ` style="text-align: ${align};"` : '';
}

/**
 * Рисует таблицу: строка из одних `th` уходит в шапку.
 *
 * @param node - узел таблицы
 * @param origin - адрес сайта
 * @returns HTML
 */
function renderTable(node, origin) {
  const caption = node.children.find((child) => child.type === 'caption');
  const headRows = [];
  const bodyRows = [];

  for (const row of node.children) {
    if (row.type !== 'tr') {
      continue;
    }

    const cells = row.children.filter(
      (cell) => cell.type === 'th' || cell.type === 'td',
    );

    const isHead =
      cells.length > 0 && cells.every((cell) => cell.type === 'th');

    const tag = isHead ? 'th' : 'td';

    const html = cells
      .map(
        (cell) =>
          `<${tag}${renderAlignment(cell)}>${renderInline(cell.children, origin).trim()}</${tag}>`,
      )
      .join('');

    (isHead ? headRows : bodyRows).push(`<tr>${html}</tr>`);
  }

  return [
    '<table>',
    caption
      ? `<caption>${renderInline(caption.children, origin).trim()}</caption>`
      : '',
    headRows.length > 0 ? `<thead>${headRows.join('')}</thead>` : '',
    `<tbody>${bodyRows.join('')}</tbody></table>`,
  ].join('');
}

/**
 * Рисует список; вложенный список ложится в предыдущий пункт.
 *
 * @param node - узел списка
 * @param origin - адрес сайта
 * @returns HTML
 */
function renderList(node, origin) {
  const items = [];

  for (const child of node.children) {
    if (child.type === 'li') {
      items.push(renderInline(child.children, origin).trim());
    } else if (child.type === 'list') {
      items.push(`${items.pop() ?? ''}${renderList(child, origin)}`);
    }
  }

  const tag = node.attributes.type === 'ordered' ? 'ol' : 'ul';

  return `<${tag}>${items.map((item) => `<li>${item}</li>`).join('')}</${tag}>`;
}

/**
 * Рисует блочную марку.
 *
 * @param node - узел блока
 * @param origin - адрес сайта
 * @returns HTML
 */
function renderBlock(node, origin) {
  switch (node.type) {
    case 'heading': {
      const written = Number.parseInt(node.attributes.level, 10) || 1;

      const level =
        Math.min(Math.max(written, 1), MAX_HEADING_LEVEL) + HEADING_SHIFT;

      return `<h${level}>${renderInline(node.children, origin).trim()}</h${level}>`;
    }
    case 'paragraph':
      return `<p${renderAlignment(node)}>${renderInline(node.children, origin).trim()}</p>`;
    case 'quote':
      return `<blockquote>${renderFlow(node.children, origin)}</blockquote>`;
    case 'list':
      return renderList(node, origin);
    case 'table':
      return renderTable(node, origin);
    default:
      return '<hr>';
  }
}

/**
 * Рисует узлы потоком: блоки — сами по себе, текст между ними — абзацами.
 *
 * @param nodes - узлы дерева
 * @param origin - адрес сайта
 * @returns HTML
 */
function renderFlow(nodes, origin) {
  const parts = [];

  let run = [];

  /** Закрывает накопленный абзац. */
  const flush = () => {
    const html = renderInline(run, origin).trim();

    if (html) {
      parts.push(`<p>${html}</p>`);
    }

    run = [];
  };

  for (const node of nodes) {
    if (BLOCK_TYPES.has(node.type)) {
      flush();
      parts.push(renderBlock(node, origin));
    } else {
      run.push(node);
    }
  }

  flush();

  return parts.join('');
}

/**
 * Описание сайта в HTML.
 *
 * @param blocks - абзацы описания
 * @param origin - адрес сайта для ссылок
 * @returns HTML; пусто — описания нет
 */
export function siteMarkupToHtml(blocks, origin) {
  return (blocks ?? [])
    .map((block) => renderFlow(parseSiteMarkup(block), origin))
    .join('');
}

/**
 * Раскладывает абзац описания в ряд, раскрывая списки: ссылка на предмет и
 * текст перед ней («10 факелов») остаются соседями.
 *
 * @param block - абзац описания
 * @returns узлы абзаца и пунктов его списков
 */
export function flattenSiteMarkup(block) {
  const flat = [];

  /**
   * Обходит узлы, раскрывая списки.
   *
   * @param nodes - узлы дерева
   */
  const visit = (nodes) => {
    for (const node of nodes) {
      if (node.type === 'list' || node.type === 'li') {
        visit(node.children);
      } else {
        flat.push(node);
      }
    }
  };

  visit(parseSiteMarkup(block));

  return flat;
}

/**
 * Текст одного узла.
 *
 * @param node - узел дерева
 * @returns простой текст
 */
export function siteNodeText(node) {
  return nodesToText([node]);
}
