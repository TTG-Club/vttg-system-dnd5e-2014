/**
 * Скачивает карточки предметов с сайта TTG Club.
 *
 * В выгрузке для VTTG (`/api/v2/vttg/changes`) предметов нет, поэтому берутся
 * карточки, которые показывает сам сайт: список раздела и страница каждого
 * предмета. Сайт отвечает не чаще 200 раз в минуту и дальше отдаёт 429 —
 * запросы идут с запасом под этим пределом, и вся загрузка занимает около
 * пятнадцати минут.
 *
 * Адреса картинок в карточках часто мёртвые: файлы со старого сайта не
 * переехали. Каждая картинка проверяется запросом заголовков, и в записи
 * попадают только живые.
 */

/** Разделы сайта с предметами */
const ITEM_LISTS = {
  weapons: '/weapons',
  armors: '/armors',
  items: '/items',
  magicItems: '/items/magic',
};

const API_PATH = '/api/v1';

/** Сколько карточек запрашивается одновременно */
const WORKER_COUNT = 4;

/**
 * Пауза каждого потока между карточками: четыре потока делают не больше 185
 * запросов в минуту
 */
const REQUEST_INTERVAL_MS = 1300;

const REQUEST_TIMEOUT_MS = 30 * 1000;

const MAX_ATTEMPTS = 8;

/** Ожидание после сбоя, если сайт не сказал, сколько ждать */
const RETRY_DELAY_MS = 5 * 1000;

const TOO_MANY_REQUESTS = 429;

const FIRST_SERVER_ERROR = 500;

/**
 * Сколько карточек сайт может не отдать: одна сломанная страница не должна
 * оставить без компендиума весь релиз, а массовый сбой — должен
 */
const MAX_MISSING_CARDS = 5;

/** Как часто сообщать о ходе загрузки */
const PROGRESS_STEP = 200;

/** Запрос списка целиком: `limit: -1` — без разбивки на страницы */
const LIST_REQUEST = {
  page: 0,
  limit: -1,
  search: { value: '', exact: false },
  order: [{ field: 'name', direction: 'asc' }],
};

/**
 * Ждёт заданное время.
 *
 * @param duration - миллисекунды
 */
function wait(duration) {
  return new Promise((resolve) => {
    setTimeout(resolve, duration);
  });
}

/**
 * Делает запрос, пережидая ограничение частоты и сбои сервера.
 *
 * @param url - адрес
 * @param options - параметры `fetch`
 * @returns ответ сайта, в том числе отказ вроде 404
 */
async function requestSite(url, options) {
  let reason = '';

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let delay = RETRY_DELAY_MS;

    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (
        response.status !== TOO_MANY_REQUESTS
        && response.status < FIRST_SERVER_ERROR
      ) {
        return response;
      }

      reason = `статус ${response.status}`;

      const seconds = Number(response.headers.get('retry-after'));

      if (seconds > 0) {
        delay = seconds * 1000;
      }
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }

    await wait(delay);
  }

  throw new Error(`${url} не ответил: ${reason}`);
}

/**
 * Запрашивает JSON.
 *
 * @param url - адрес
 * @param body - тело запроса
 * @returns разобранный ответ
 */
async function postJson(url, body) {
  const response = await requestSite(url, {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`${url} не ответил: статус ${response.status}`);
  }

  return response.json();
}

/**
 * Обрабатывает очередь в несколько потоков с паузой под ограничением частоты.
 *
 * @param queue - задания
 * @param handle - обработка одного задания
 * @param reportProgress - сообщение о числе готовых заданий
 */
async function runThrottled(queue, handle, reportProgress) {
  let started = 0;
  let finished = 0;

  /** Поток: берёт задания из очереди, пока они есть. */
  const work = async () => {
    while (started < queue.length) {
      const task = queue[started];

      started += 1;

      await handle(task);

      finished += 1;

      if (finished % PROGRESS_STEP === 0) {
        reportProgress(finished);
      }

      await wait(REQUEST_INTERVAL_MS);
    }
  };

  await Promise.all(Array.from({ length: WORKER_COUNT }, work));
}

/**
 * Оставляет в карточках только картинки, которые сайт отдаёт. Картинка не
 * стоит сорванного релиза, поэтому любой сбой проверки — «картинки нет».
 *
 * @param entries - карточки `{ url, card }`
 * @param origin - адрес сайта
 * @param report - куда сообщать о ходе загрузки
 */
async function keepLiveImages(entries, origin, report) {
  const queue = entries.filter(({ card }) => card.images?.length > 0);

  let live = 0;

  await runThrottled(
    queue,
    async ({ card }) => {
      const [image] = card.images;

      const isLive = await requestSite(new URL(image, origin).href, {
        method: 'HEAD',
      }).then(
        (response) => response.ok,
        () => false,
      );

      card.images = isLive ? [image] : [];
      live += isLive ? 1 : 0;
    },
    (finished) => report(`картинки: ${finished} из ${queue.length}`),
  );

  report(`картинок открывается: ${live} из ${queue.length}`);
}

/**
 * Скачивает все карточки предметов.
 *
 * @param origin - адрес сайта
 * @param report - куда сообщать о ходе загрузки
 * @returns карточки по разделам: `{ url, card }`
 */
export async function downloadSiteItems(origin, report = () => {}) {
  const result = {};
  const queue = [];

  for (const [key, listPath] of Object.entries(ITEM_LISTS)) {
    const list = await postJson(
      `${origin}${API_PATH}${listPath}`,
      LIST_REQUEST,
    );

    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(`${origin}${listPath}: сайт не вернул список предметов`);
    }

    result[key] = Array.from({ length: list.length });

    list.forEach((entry, index) => queue.push({ key, index, url: entry.url }));
  }

  report(
    `предметов на сайте: ${queue.length}, загрузка займёт минут пятнадцать`,
  );

  const missing = [];

  await runThrottled(
    queue,
    async ({ key, index, url }) => {
      const address = url.split('/').map(encodeURIComponent).join('/');

      try {
        // Порядок списка сохраняется: от него зависит, какая из одноимённых
        // записей первая
        result[key][index] = {
          url,
          card: await postJson(`${origin}${API_PATH}${address}`),
        };
      } catch (error) {
        missing.push(url);
        report(error instanceof Error ? error.message : String(error));

        if (missing.length > MAX_MISSING_CARDS) {
          throw error;
        }
      }
    },
    (finished) => report(`предметы: ${finished} из ${queue.length}`),
  );

  if (missing.length > 0) {
    report(`сайт не отдал предметы, их не будет: ${missing.join(', ')}`);
  }

  const cards = Object.fromEntries(
    Object.entries(result).map(([key, entries]) => [
      key,
      entries.filter((entry) => entry !== undefined),
    ]),
  );

  await keepLiveImages(cards.magicItems, origin, report);

  return cards;
}
