import { MOD, hidKeyName, platform } from "./keyboard";
import type { Step } from "./x7";
import { PRESET_EN, lang, tr } from "./i18n";

/** Что можно поставить на кнопку X7 одним действием (сочетание с модификатором станет коротким макросом). */
export type Binding =
  | { kind: "mouse"; button: number }            // 1-based
  | { kind: "key"; mod: number; key: number }
  | { kind: "consumer"; usage: number }
  | { kind: "system"; usage: number }
  | { kind: "dpi" }
  | { kind: "dpiLevel"; level: number }   // 0-based: «dpi 0…5» Oscar = 2bf0…2bf5
  | { kind: "default" };

export const presetTitle = (it: LibItem) => (lang.value === "en" ? PRESET_EN[it.id] ?? it.title : it.title);

export type LibAction = { kind: "binding"; binding: Binding } | { kind: "template"; id: string } | { kind: "steps"; name: string; steps: Step[] } | { kind: "lib"; id: string };

export interface LibItem {
  id: string;
  title: string;
  icon: string;          // имя Material Symbol
  action: LibAction;
  note?: string;
}

export interface LibCategory {
  id: string;
  title: string;
  icon: string;
  sections: { title: string; items: LibItem[] }[];
}

const { ctrl, shift, alt, cmd } = MOD;
const k = (id: string, title: string, icon: string, mod: number, key: number, note?: string): LibItem =>
  ({ id, title, icon, note, action: { kind: "binding", binding: { kind: "key", mod, key } } });
const b = (id: string, title: string, icon: string, binding: Binding, note?: string): LibItem =>
  ({ id, title, icon, note, action: { kind: "binding", binding } });

export const SYSTEM: LibItem[] = [
  k("mission", "Mission Control", "view_quilt", ctrl, 0x52),
  k("expose", "Окна приложения", "stacks", ctrl, 0x51),
  k("space_left", "Рабочий стол слева", "arrow_back", ctrl, 0x50),
  k("space_right", "Рабочий стол справа", "arrow_forward", ctrl, 0x4f),
  k("show_desktop", "Показать рабочий стол", "desktop_windows", 0, 0x44, "Если F11 назначена на рабочий стол"),
  k("spotlight", "Spotlight", "search", cmd, 0x2c),
  k("app_switch", "Следующее приложение", "tab", cmd, 0x2b),
  k("emoji", "Эмодзи и символы", "mood", ctrl | cmd, 0x2c),
  k("fullscreen", "Полный экран", "fullscreen", ctrl | cmd, 0x09),
  k("minimize", "Свернуть окно", "minimize", cmd, 0x10),
  k("hide", "Скрыть приложение", "visibility_off", cmd, 0x0b),
  k("close_window", "Закрыть окно", "close", cmd, 0x1a),
  k("quit", "Завершить приложение", "power_settings_new", cmd, 0x14),
  k("force_quit", "Принудительно завершить", "report", cmd | alt, 0x29),
  k("lock", "Заблокировать экран", "lock", ctrl | cmd, 0x14),
  k("next_window", "Следующее окно приложения", "flip_to_front", cmd, 0x35),
  k("hide_others", "Скрыть остальные", "hide_source", cmd | alt, 0x0b),
  k("dock", "Показать / скрыть Dock", "dock_to_bottom", cmd | alt, 0x07),
  k("input_source", "Сменить раскладку", "language", ctrl, 0x2c, "Если в настройках включено ⌃Space"),
  k("settings_app", "Настройки приложения", "settings", cmd, 0x36),
  k("finder_goto", "Finder: перейти к папке", "drive_file_move", cmd | shift, 0x0a),
  k("finder_apps", "Finder: Программы", "apps", cmd | shift, 0x04),
  k("finder_downloads", "Finder: Загрузки", "download", cmd | alt, 0x0f),
  k("finder_hidden", "Finder: скрытые файлы", "visibility", cmd | shift, 0x37),
];

export const SCREENSHOTS: LibItem[] = [
  k("shot_full", "Снимок всего экрана", "screenshot_monitor", cmd | shift, 0x20),
  k("shot_area", "Снимок области", "screenshot_region", cmd | shift, 0x21),
  k("shot_panel", "Панель снимков и записи", "screen_record", cmd | shift, 0x22),
  k("shot_clip", "Снимок области в буфер", "content_paste", ctrl | cmd | shift, 0x21),
  k("shot_full_clip", "Снимок экрана в буфер", "content_paste_go", ctrl | cmd | shift, 0x20),
];

export const EDITING: LibItem[] = [
  k("copy", "Копировать", "content_copy", cmd, 0x06),
  k("paste", "Вставить", "content_paste", cmd, 0x19),
  k("paste_plain", "Вставить без форматирования", "format_clear", cmd | alt | shift, 0x19),
  k("cut", "Вырезать", "content_cut", cmd, 0x1b),
  k("undo", "Отменить", "undo", cmd, 0x1d),
  k("redo", "Повторить", "redo", cmd | shift, 0x1d),
  k("select_all", "Выделить всё", "select_all", cmd, 0x04),
  k("save", "Сохранить", "save", cmd, 0x16),
  k("find", "Найти", "search", cmd, 0x09),
  k("enter", "Return", "keyboard_return", 0, 0x28),
  k("escape", "Escape", "cancel", 0, 0x29),
  k("new_doc", "Новый документ / окно", "note_add", cmd, 0x11),
  k("open_doc", "Открыть", "folder_open", cmd, 0x12),
  k("print", "Печать", "print", cmd, 0x13),
  k("find_next", "Найти далее", "search", cmd, 0x0a),
  k("bold", "Жирный", "format_bold", cmd, 0x05),
  k("italic", "Курсив", "format_italic", cmd, 0x0c),
  k("underline", "Подчёркнутый", "format_underlined", cmd, 0x18),
];

export const TEXT_NAV: LibItem[] = [
  k("line_start", "В начало строки", "first_page", cmd, 0x50),
  k("line_end", "В конец строки", "last_page", cmd, 0x4f),
  k("word_left", "На слово влево", "keyboard_double_arrow_left", alt, 0x50),
  k("word_right", "На слово вправо", "keyboard_double_arrow_right", alt, 0x4f),
  k("doc_start", "В начало документа", "vertical_align_top", cmd, 0x52),
  k("doc_end", "В конец документа", "vertical_align_bottom", cmd, 0x51),
  k("del_word", "Удалить слово", "backspace", alt, 0x2a),
  k("del_line", "Удалить до начала строки", "format_strikethrough", cmd, 0x2a),
  k("page_up", "Страница вверх", "keyboard_arrow_up", 0, 0x4b),
  k("page_down", "Страница вниз", "keyboard_arrow_down", 0, 0x4e),
];

export const BROWSER: LibItem[] = [
  k("back", "Назад", "arrow_back_ios", cmd, 0x2f),
  k("forward", "Вперёд", "arrow_forward_ios", cmd, 0x30),
  k("reload", "Обновить страницу", "refresh", cmd, 0x15),
  k("new_tab", "Новая вкладка", "add_box", cmd, 0x17),
  k("close_tab", "Закрыть вкладку", "tab_close", cmd, 0x1a),
  k("reopen_tab", "Вернуть закрытую вкладку", "undo", cmd | shift, 0x17),
  k("next_tab", "Следующая вкладка", "last_page", ctrl, 0x2b),
  k("prev_tab", "Предыдущая вкладка", "first_page", ctrl | shift, 0x2b),
  k("zoom_in", "Увеличить масштаб", "zoom_in", cmd, 0x2e),
  k("zoom_out", "Уменьшить масштаб", "zoom_out", cmd, 0x2d),
  k("zoom_reset", "Масштаб 100 %", "fit_screen", cmd, 0x27),
  k("address", "Адресная строка", "link", cmd, 0x0f),
  k("bookmark", "В закладки", "bookmark_add", cmd, 0x07),
  k("history", "История", "history", cmd, 0x1c),
  k("downloads_b", "Загрузки браузера", "download", cmd | shift, 0x0d),
  k("incognito", "Окно инкогнито", "visibility_off", cmd | shift, 0x11),
  k("devtools", "Инструменты разработчика", "code", cmd | alt, 0x0c),
  k("hard_reload", "Обновить без кэша", "sync", cmd | shift, 0x15),
  k("tab_first", "Первая вкладка", "looks_one", cmd, 0x1e),
  k("tab_last", "Последняя вкладка", "filter_9_plus", cmd, 0x26),
];

// ---------- Программы: созвоны и код (macOS) ----------
export const CALLS: LibItem[] = [
  k("zoom_mute", "Zoom: микрофон", "mic_off", cmd | shift, 0x04),
  k("zoom_video", "Zoom: камера", "videocam_off", cmd | shift, 0x19),
  k("meet_mute", "Google Meet: микрофон", "mic_off", cmd, 0x07),
  k("meet_video", "Google Meet: камера", "videocam_off", cmd, 0x08),
  k("teams_mute", "Teams: микрофон", "mic_off", cmd | shift, 0x10),
  k("discord_mute", "Discord: микрофон", "mic_off", cmd | shift, 0x10),
  k("discord_deafen", "Discord: звук", "headset_off", cmd | shift, 0x07),
  k("tg_search", "Telegram: поиск", "search", cmd, 0x09),
];
export const CODE: LibItem[] = [
  k("vs_quick", "VS Code: быстрое открытие", "search", cmd, 0x13),
  k("vs_palette", "VS Code: палитра команд", "terminal", cmd | shift, 0x13),
  k("vs_comment", "VS Code: закомментировать", "code_off", cmd, 0x38),
  k("vs_sidebar", "VS Code: боковая панель", "side_navigation", cmd, 0x05),
  k("vs_terminal", "VS Code: терминал", "terminal", ctrl, 0x35),
  k("vs_search", "VS Code: поиск по проекту", "manage_search", cmd | shift, 0x09),
  k("vs_back", "VS Code: назад к месту", "undo", ctrl, 0x2d),
];

export const MEDIA: LibItem[] = [
  b("play", "Воспроизведение / пауза", "play_pause", { kind: "consumer", usage: 0xcd }),
  b("next", "Следующий трек", "skip_next", { kind: "consumer", usage: 0xb5 }),
  b("prev", "Предыдущий трек", "skip_previous", { kind: "consumer", usage: 0xb6 }),
  b("vol_up", "Громкость +", "volume_up", { kind: "consumer", usage: 0xe9 }),
  b("vol_down", "Громкость −", "volume_down", { kind: "consumer", usage: 0xea }),
  b("mute", "Без звука", "volume_off", { kind: "consumer", usage: 0xe2 }),
  b("stop", "Стоп", "stop", { kind: "consumer", usage: 0xb7 }),
  b("bright_up", "Яркость экрана +", "brightness_high", { kind: "consumer", usage: 0x6f }, "Работает не на всех системах и мониторах"),
  b("bright_down", "Яркость экрана −", "brightness_low", { kind: "consumer", usage: 0x70 }, "Работает не на всех системах и мониторах"),
  b("calc", "Калькулятор", "calculate", { kind: "consumer", usage: 0x192 }, "Windows"),
  b("mail", "Почта", "mail", { kind: "consumer", usage: 0x18a }, "Windows"),
  b("my_pc", "Этот компьютер", "computer", { kind: "consumer", usage: 0x194 }, "Windows"),
  b("browser_home", "Домашняя страница браузера", "home", { kind: "consumer", usage: 0x223 }),
  b("sleep", "Сон", "bedtime", { kind: "system", usage: 0x82 }),
  b("power", "Выключение", "power_settings_new", { kind: "system", usage: 0x81 }, "Спросит подтверждение в системе"),
];

export const MOUSE: LibItem[] = [
  b("m_left", "Левый клик", "left_click", { kind: "mouse", button: 1 }),
  b("m_right", "Правый клик", "right_click", { kind: "mouse", button: 2 }),
  b("m_middle", "Средний клик", "mouse", { kind: "mouse", button: 3 }),
  b("m_back", "Назад (кнопка 4)", "arrow_back", { kind: "mouse", button: 4 }),
  b("m_forward", "Вперёд (кнопка 5)", "arrow_forward", { kind: "mouse", button: 5 }),
];

export const DPI_ACTIONS: LibItem[] = [
  b("dpi_cycle", "Цикл DPI", "speed", { kind: "dpi" }, "Переключает уровни DPI по кругу"),
  ...Array.from({ length: 6 }, (_, i) => b(`dpi_l${i + 1}`, `DPI: уровень ${i + 1}`, "speed", { kind: "dpiLevel", level: i }, "Сразу включает этот уровень DPI (например, «снайперский»)")),
  b("disabled", "Отключить кнопку", "block", { kind: "default" }, "Код null: кнопка ничего не делает. Левая кнопка всё равно кликает — она зашита в железе"),
];

export const KEYS: LibItem[] = [
  ...Array.from({ length: 26 }, (_, i) => k(`key_${0x04 + i}`, hidKeyName(0x04 + i).toUpperCase(), "keyboard", 0, 0x04 + i)),
  ...Array.from({ length: 10 }, (_, i) => k(`key_${0x1e + i}`, hidKeyName(0x1e + i), "pin", 0, 0x1e + i)),
  ...Array.from({ length: 12 }, (_, i) => k(`key_${0x3a + i}`, `F${i + 1}`, "function", 0, 0x3a + i)),
  k("key_space", "Пробел", "space_bar", 0, 0x2c),
  k("key_tab", "Tab", "keyboard_tab", 0, 0x2b),
  k("key_bs", "Backspace", "backspace", 0, 0x2a),
  k("key_up", "Стрелка вверх", "arrow_upward", 0, 0x52),
  k("key_down", "Стрелка вниз", "arrow_downward", 0, 0x51),
  k("key_left", "Стрелка влево", "arrow_back", 0, 0x50),
  k("key_right", "Стрелка вправо", "arrow_forward", 0, 0x4f),
  k("key_del", "Delete", "backspace", 0, 0x4c),
  k("key_home", "Home", "first_page", 0, 0x4a),
  k("key_end", "End", "last_page", 0, 0x4d),
  k("key_prtsc", "Print Screen", "screenshot_monitor", 0, 0x46),
];

/** Кнопка мыши = зажатый модификатор (байт модификаторов без клавиши). */
export const MODIFIERS: LibItem[] = [
  k("mod_cmd", "Держать ⌘ Command / Win", "keyboard_command_key", cmd, 0, "Пока кнопка зажата — как зажатый ⌘ (на Windows — Win)"),
  k("mod_alt", "Держать ⌥ Option / Alt", "keyboard_option_key", alt, 0),
  k("mod_ctrl", "Держать ⌃ Control", "keyboard_control_key", ctrl, 0),
  k("mod_shift", "Держать ⇧ Shift", "shift", shift, 0),
  k("mod_rcmd", "Держать правый ⌘ / Win", "keyboard_command_key", 0x80, 0, "Правые модификаторы иногда настраивают отдельно (Karabiner, AutoHotkey)"),
  k("mod_ralt", "Держать правый ⌥ / AltGr", "keyboard_option_key", 0x40, 0),
  k("mod_cmd_shift", "Держать ⌘⇧", "keyboard_command_key", cmd | shift, 0),
  k("mod_ctrl_alt", "Держать ⌃⌥", "keyboard_control_key", ctrl | alt, 0),
  k("mod_hyper", "Hyper: ⌃⌥⇧⌘", "hub", ctrl | alt | shift | cmd, 0, "Все четыре модификатора — удобно для своих сочетаний"),
];

/** F13–F24: на клавиатурах их нет — свободны для своих сочетаний в системе. */
export const FREE_F: LibItem[] = Array.from({ length: 12 }, (_, i) =>
  k(`key_f${13 + i}`, `F${13 + i}`, "function", 0, 0x68 + i,
    "Нет на обычной клавиатуре — назначьте на неё действие в системе: macOS — Настройки → Клавиатура → Сочетания клавиш, Windows — PowerToys / AutoHotkey"));

export const TEMPLATES: LibItem[] = [
  { id: "tpl_double", title: "Двойной клик", icon: "ads_click", action: { kind: "template", id: "double" } },
  { id: "tpl_triple", title: "Тройной клик", icon: "touch_app", action: { kind: "template", id: "triple" } },
  { id: "tpl_3xfire", title: "3XFire (три выстрела)", icon: "local_fire_department", action: { kind: "template", id: "3xfire" }, note: "Заводской макрос кнопки «3X»" },
  { id: "tpl_copy_paste", title: "Копировать и вставить", icon: "content_copy", action: { kind: "template", id: "copypaste" } },
];

export function templateSteps(id: string): { name: string; steps: Step[] } | undefined {
  const click: Step[] = [{ t: "mouseDown", button: 1 }, { t: "delay", ms: 25 }, { t: "mouseUp", button: 1 }];
  const gap: Step = { t: "delay", ms: 40 };
  switch (id) {
    case "double": return { name: tr("Двойной клик", "Double Click"), steps: [...click, gap, ...click] };
    case "triple": return { name: tr("Тройной клик", "Triple Click"), steps: [...click, gap, ...click, gap, ...click] };
    case "3xfire": {
      const c64: Step[] = [{ t: "mouseDown", button: 1 }, { t: "delay", ms: 64 }, { t: "mouseUp", button: 1 }];
      // точная копия заводского макроса X-710BK (с паузой 10 мс в конце), чтобы «Сброс» не плодил копию
      return { name: "3XFire", steps: [...c64, { t: "delay", ms: 64 }, ...c64, { t: "delay", ms: 64 }, ...c64, { t: "delay", ms: 10 }] };
    }
    case "copypaste": {
      const m = platform.value === "win" ? ctrl : cmd;
      return {
      name: tr("Копировать и вставить", "Copy & Paste"),
      steps: [
        { t: "keyDown", mod: m, key: 0x06 }, { t: "delay", ms: 20 }, { t: "keyUp", mod: m, key: 0x06 },
        { t: "delay", ms: 60 },
        { t: "keyDown", mod: m, key: 0x19 }, { t: "delay", ms: 20 }, { t: "keyUp", mod: m, key: 0x19 },
      ],
    };
    }
  }
}

// ---------- Windows (бит «cmd» = клавиша Win) ----------
const win = cmd;

export const WIN_SYSTEM: LibItem[] = [
  k("w_taskview", "Представление задач", "view_quilt", win, 0x2b),
  k("w_alttab", "Переключить окно (Alt+Tab)", "tab", alt, 0x2b),
  k("w_desk_left", "Рабочий стол слева", "arrow_back", ctrl | win, 0x50),
  k("w_desk_right", "Рабочий стол справа", "arrow_forward", ctrl | win, 0x4f),
  k("w_show_desktop", "Показать рабочий стол", "desktop_windows", win, 0x07),
  k("w_explorer", "Проводник", "folder_open", win, 0x08),
  k("w_search", "Поиск", "search", win, 0x16),
  k("w_run", "Выполнить", "terminal", win, 0x15),
  k("w_settings", "Параметры", "settings", win, 0x0c),
  k("w_clipboard", "Журнал буфера обмена", "content_paste_search", win, 0x19),
  k("w_emoji", "Эмодзи", "mood", win, 0x37),
  k("w_gamebar", "Xbox Game Bar", "sports_esports", win, 0x0a),
  k("w_maximize", "Развернуть окно", "fullscreen", win, 0x52),
  k("w_minimize", "Свернуть окно", "minimize", win, 0x51),
  k("w_snap_left", "Окно к левому краю", "align_horizontal_left", win, 0x50),
  k("w_snap_right", "Окно к правому краю", "align_horizontal_right", win, 0x4f),
  k("w_close", "Закрыть окно (Alt+F4)", "close", alt, 0x3d),
  k("w_taskmgr", "Диспетчер задач", "monitoring", ctrl | shift, 0x29),
  k("w_lock", "Заблокировать компьютер", "lock", win, 0x0f),
  k("w_quick", "Быстрые настройки", "tune", win, 0x04),
  k("w_notif", "Уведомления и календарь", "notifications", win, 0x11),
  k("w_minimize_all", "Свернуть все окна", "minimize", win, 0x10),
  k("w_new_desktop", "Новый рабочий стол", "add_to_queue", win | ctrl, 0x07),
  k("w_close_desktop", "Закрыть рабочий стол", "remove_from_queue", win | ctrl, 0x3d),
  k("w_move_monitor_l", "Окно на левый монитор", "keyboard_double_arrow_left", win | shift, 0x50),
  k("w_move_monitor_r", "Окно на правый монитор", "keyboard_double_arrow_right", win | shift, 0x4f),
  k("w_project", "Второй экран / проектор", "cast", win, 0x13),
  k("w_cast", "Трансляция на устройство", "cast_connected", win, 0x0e),
  k("w_dictation", "Голосовой ввод", "mic", win, 0x0b),
  k("w_quicklink", "Меню Win+X", "menu", win, 0x1b),
  k("w_mic_mute", "Микрофон в звонке", "mic_off", win | alt, 0x0e),
  k("w_hdr", "HDR вкл / выкл", "hdr_on", win | alt, 0x05),
  k("w_gpu_reset", "Перезапуск видеодрайвера", "restart_alt", win | ctrl | shift, 0x05),
  k("w_switch_lang", "Сменить раскладку", "language", win, 0x2c),
];

export const WIN_SCREENSHOTS: LibItem[] = [
  k("w_snip", "Ножницы: снимок области", "screenshot_region", win | shift, 0x16),
  k("w_prtsc", "Print Screen", "screenshot_monitor", 0, 0x46),
  k("w_prtsc_save", "Снимок экрана в файл", "save", win, 0x46),
  k("w_prtsc_window", "Снимок активного окна", "web_asset", alt, 0x46),
  k("w_record", "Запись экрана (Game Bar)", "screen_record", win | alt, 0x15),
];

export const WIN_EDITING: LibItem[] = [
  k("w_copy", "Копировать", "content_copy", ctrl, 0x06),
  k("w_paste", "Вставить", "content_paste", ctrl, 0x19),
  k("w_paste_plain", "Вставить без форматирования", "format_clear", ctrl | shift, 0x19),
  k("w_cut", "Вырезать", "content_cut", ctrl, 0x1b),
  k("w_undo", "Отменить", "undo", ctrl, 0x1d),
  k("w_redo", "Повторить", "redo", ctrl, 0x1c),
  k("w_select_all", "Выделить всё", "select_all", ctrl, 0x04),
  k("w_save", "Сохранить", "save", ctrl, 0x16),
  k("w_find", "Найти", "search", ctrl, 0x09),
  k("w_delete", "Delete", "backspace", 0, 0x4c),
  k("w_enter", "Enter", "keyboard_return", 0, 0x28),
  k("w_escape", "Esc", "cancel", 0, 0x29),
  k("w_new", "Новый документ / окно", "note_add", ctrl, 0x11),
  k("w_open", "Открыть", "folder_open", ctrl, 0x12),
  k("w_print", "Печать", "print", ctrl, 0x13),
  k("w_rename", "Переименовать (F2)", "edit", 0, 0x3b),
  k("w_bold", "Жирный", "format_bold", ctrl, 0x05),
  k("w_italic", "Курсив", "format_italic", ctrl, 0x0c),
  k("w_underline", "Подчёркнутый", "format_underlined", ctrl, 0x18),
  k("w_new_folder", "Проводник: новая папка", "create_new_folder", ctrl | shift, 0x11),
];

export const WIN_TEXT_NAV: LibItem[] = [
  k("w_home", "В начало строки", "first_page", 0, 0x4a),
  k("w_end", "В конец строки", "last_page", 0, 0x4d),
  k("w_word_left", "На слово влево", "keyboard_double_arrow_left", ctrl, 0x50),
  k("w_word_right", "На слово вправо", "keyboard_double_arrow_right", ctrl, 0x4f),
  k("w_doc_start", "В начало документа", "vertical_align_top", ctrl, 0x4a),
  k("w_doc_end", "В конец документа", "vertical_align_bottom", ctrl, 0x4d),
  k("w_del_word", "Удалить слово", "backspace", ctrl, 0x2a),
  k("w_page_up", "Страница вверх", "keyboard_arrow_up", 0, 0x4b),
  k("w_page_down", "Страница вниз", "keyboard_arrow_down", 0, 0x4e),
];

export const WIN_BROWSER: LibItem[] = [
  k("w_back", "Назад", "arrow_back_ios", alt, 0x50),
  k("w_forward", "Вперёд", "arrow_forward_ios", alt, 0x4f),
  k("w_reload", "Обновить страницу", "refresh", 0, 0x3e),
  k("w_new_tab", "Новая вкладка", "add_box", ctrl, 0x17),
  k("w_close_tab", "Закрыть вкладку", "tab_close", ctrl, 0x1a),
  k("w_reopen_tab", "Вернуть закрытую вкладку", "undo", ctrl | shift, 0x17),
  k("w_next_tab", "Следующая вкладка", "last_page", ctrl, 0x2b),
  k("w_prev_tab", "Предыдущая вкладка", "first_page", ctrl | shift, 0x2b),
  k("w_zoom_in", "Увеличить масштаб", "zoom_in", ctrl, 0x2e),
  k("w_zoom_out", "Уменьшить масштаб", "zoom_out", ctrl, 0x2d),
  k("w_zoom_reset", "Масштаб 100 %", "fit_screen", ctrl, 0x27),
  k("w_address", "Адресная строка", "link", ctrl, 0x0f),
  k("w_bookmark", "В закладки", "bookmark_add", ctrl, 0x07),
  k("w_history", "История", "history", ctrl, 0x0b),
  k("w_downloads_b", "Загрузки браузера", "download", ctrl, 0x0d),
  k("w_incognito", "Окно инкогнито", "visibility_off", ctrl | shift, 0x11),
  k("w_devtools", "Инструменты разработчика", "code", 0, 0x45),
  k("w_hard_reload", "Обновить без кэша", "sync", ctrl, 0x3e),
  k("w_fullscreen", "Полный экран", "fullscreen", 0, 0x44),
  k("w_tab_first", "Первая вкладка", "looks_one", ctrl, 0x1e),
  k("w_tab_last", "Последняя вкладка", "filter_9_plus", ctrl, 0x26),
];

export const WIN_CALLS: LibItem[] = [
  k("w_zoom_mute", "Zoom: микрофон", "mic_off", alt, 0x04),
  k("w_zoom_video", "Zoom: камера", "videocam_off", alt, 0x19),
  k("w_meet_mute", "Google Meet: микрофон", "mic_off", ctrl, 0x07),
  k("w_meet_video", "Google Meet: камера", "videocam_off", ctrl, 0x08),
  k("w_teams_mute", "Teams: микрофон", "mic_off", ctrl | shift, 0x10),
  k("w_discord_mute", "Discord: микрофон", "mic_off", ctrl | shift, 0x10),
  k("w_discord_deafen", "Discord: звук", "headset_off", ctrl | shift, 0x07),
  k("w_tg_search", "Telegram: поиск", "search", ctrl, 0x09),
];
export const WIN_CODE: LibItem[] = [
  k("w_vs_quick", "VS Code: быстрое открытие", "search", ctrl, 0x13),
  k("w_vs_palette", "VS Code: палитра команд", "terminal", ctrl | shift, 0x13),
  k("w_vs_comment", "VS Code: закомментировать", "code_off", ctrl, 0x38),
  k("w_vs_sidebar", "VS Code: боковая панель", "side_navigation", ctrl, 0x05),
  k("w_vs_terminal", "VS Code: терминал", "terminal", ctrl, 0x35),
  k("w_vs_search", "VS Code: поиск по проекту", "manage_search", ctrl | shift, 0x09),
  k("w_vs_back", "VS Code: назад к месту", "undo", alt, 0x50),
];

const MAC_PRESETS = [...SYSTEM, ...SCREENSHOTS, ...EDITING, ...TEXT_NAV, ...BROWSER, ...CALLS, ...CODE];
const WIN_PRESETS = [...WIN_SYSTEM, ...WIN_SCREENSHOTS, ...WIN_EDITING, ...WIN_TEXT_NAV, ...WIN_BROWSER, ...WIN_CALLS, ...WIN_CODE];
const COMMON = [...MEDIA, ...MOUSE, ...DPI_ACTIONS];

/** Все пресеты; пресеты текущей системы — первыми (по ним подписываем назначенные кнопки). */
export function allPresets(): LibItem[] {
  return platform.value === "win" ? [...WIN_PRESETS, ...COMMON, ...MAC_PRESETS] : [...MAC_PRESETS, ...COMMON, ...WIN_PRESETS];
}

/** Кнопки X-710BK — номера как в Oscar Editor. */
export const X7_BUTTONS = [
  { short: "1", name: "Левая кнопка", en: "Left button" },
  { short: "2", name: "Правая кнопка", en: "Right button" },
  { short: "3", name: "Колесо / средняя", en: "Middle / wheel" },
  { short: "4", name: "Передняя боковая", en: "Front side" },
  { short: "5", name: "Задняя боковая", en: "Rear side" },
  { short: "6", name: "Кнопка DPI", en: "DPI button" },
  { short: "7", name: "Кнопка «3X»", en: "“3X” button" },
];
export const buttonTitle = (i: number) => {
  const b = X7_BUTTONS[i];
  return b ? tr(b.name, b.en) : "";
};

/** Заводские назначения X-710BK (прочитаны из памяти мыши). */
export const X7_DEFAULTS: LibAction[] = [
  { kind: "binding", binding: { kind: "default" } },
  { kind: "binding", binding: { kind: "mouse", button: 2 } },
  { kind: "binding", binding: { kind: "mouse", button: 3 } },
  { kind: "binding", binding: { kind: "mouse", button: 4 } },
  { kind: "binding", binding: { kind: "mouse", button: 5 } },
  { kind: "binding", binding: { kind: "dpi" } },
  { kind: "template", id: "3xfire" },
];
