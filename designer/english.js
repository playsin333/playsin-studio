// Exact tokens and labels from the two shipped Dota localization tables.
export const englishGroups = {
  results: { title: 'Исход в истории', defaultOn: true, tokens: [
    ["dota_match_history_win", "ПОБЕДА", "Win"],
    ["dota_match_history_loss", "ПОРАЖЕНИЕ", "Loss"],
    ["dota_profile_recent_game_result_win", "Победа", "Win"],
    ["dota_profile_recent_game_result_loss", "Поражение", "Loss"]
  ] },
  mmr: { title: 'Рейтинг', defaultOn: true, tokens: [
    ["ranked_mmr_label", "Рейтинг", "MMR"]
  ] },
  confidence: { title: 'Уверенность в ранге', defaultOn: true, tokens: [
    ["ranked_mmr_confidence_label", "Уверенность в ранге", "Rank Confidence"]
  ] },
  menu: { title: 'Статус главного меню', defaultOn: true, tokens: [
    ["DOTA_RP_INIT", "В главном меню", "Main Menu"],
    ["#DOTA_RP_INIT", "Главное меню", "Main Menu"]
  ] },
  navigation: { title: 'Навигация в меню', defaultOn: false, tokens: [
    ["DOTA_MainMenu_Heroes", "Герои", "Heroes"],
    ["DOTA_MainMenu_Armory", "Арсенал", "Armory"],
    ["DOTA_MainMenu_Watch", "Просмотр", "Watch"],
    ["DOTA_MainMenu_Learn", "База знаний", "Learn"],
    ["DOTA_MainMenu_Mods", "Игротека", "Arcade"],
    ["DOTA_MainMenu_Store", "Магазин", "Store"]
  ] },
  postgame: { title: 'Экран после матча', defaultOn: false, tokens: [
    ["dota_game_end_victory_title_radiant", "Победа сил Света", "Radiant Victory"],
    ["dota_game_end_victory_title_dire", "Победа сил Тьмы", "Dire Victory"],
    ["dota_post_game_radiant_victory", "Победа сил Света", "Radiant Victory"],
    ["dota_post_game_dire_victory", "Победа сил Тьмы", "Dire Victory"],
    ["DOTA_Winner_GoodGuys", "Победа сил Света", "Radiant Victory"],
    ["DOTA_Winner_BadGuys", "Победа сил Тьмы", "Dire Victory"],
    ["dota_postgame_scoreboard", "Статистика", "Scoreboard"],
    ["dota_page_match_details_header_match_id", "№ матча:", "Match ID"],
    ["MD_DURATION_LABEL", "ПРОДОЛЖИТЕЛЬНОСТЬ", "DURATION"]
  ] },
  scoreboard: { title: 'Таблица и статистика', defaultOn: false, tokens: [
    ["DOTA_Scoreboard_kills", "УБИЙСТВА", "KILLS"],
    ["DOTA_Scoreboard_deaths", "СМЕРТИ", "DEATHS"],
    ["DOTA_Scoreboard_assists", "ПОМОЩЬ", "ASSISTS"],
    ["DOTA_Scoreboard_Header_Level", "УРОВЕНЬ", "LEVEL"],
    ["DOTA_Page_Post_Game_Personal_NetWorth_Key", "Ценность", "Net Worth"],
    ["DOTA_Page_Post_Game_Personal_LH_Key", "Добито", "Last Hits"],
    ["DOTA_Page_Post_Game_Personal_Denies_Key", "Не отдано", "Denies"],
    ["dota_page_match_details_legend_gold_per_min", "З/М", "GPM"],
    ["dota_page_match_details_legend_xp_per_min", "О/М", "XPM"]
  ] },
  profile: { title: 'Профиль и история', defaultOn: false, tokens: [
    ["DOTA_Profile_ProfilePage", "Профиль", "Profile"],
    ["DOTA_Profile_RecentGamesPage", "Недавние игры", "Recent Games"],
    ["DOTA_Profile_History_MatchHistoryTab", "История игр", "Match History"],
    ["DOTA_Profile_History_TeammatesTab", "Союзники", "Teammates"],
    ["DOTA_Profile_TrophyPage", "Трофеи", "Trophies"],
    ["DOTA_Profile_HeroStatsPage", "Статистика", "Stats"],
    ["DOTA_Profile_BattleStatsPage", "Боевая статистика", "Battle Stats"],
    ["DOTA_Profile_LifetimeStats", "Статистика за всё время", "Lifetime Stats"]
  ] },
  heroes: { title: 'Фильтры героев', defaultOn: false, tokens: [
    ["DOTA_HeroSelectorCategory_PrimaryAttribute_Strength", "Сила", "Strength"],
    ["DOTA_HeroSelectorCategory_PrimaryAttribute_Agility", "Ловкость", "Agility"],
    ["DOTA_HeroSelectorCategory_PrimaryAttribute_Intelligence", "Интеллект", "Intelligence"],
    ["DOTA_HeroSelectorCategory_PrimaryAttribute_All", "Универсальные", "Universal"],
    ["DOTA_HeroSelectorCategory_AttackRange_Melee", "Ближ. бой", "Melee"],
    ["DOTA_HeroSelectorCategory_AttackRange_Ranged", "Дальн. бой", "Ranged"],
    ["DOTA_HeroComplexity", "Сложность", "Complexity"],
    ["DOTA_HeroLoadout_Roles", "Роли", "Roles"]
  ] }
};

// Four groups predate 0.9. New translations are opt-in for existing projects.
export function normaliseEnglish(input = {}) {
  return Object.fromEntries(Object.entries(englishGroups).map(([key, group]) =>
    [key, typeof input?.[key] === 'boolean' ? input[key] : group.defaultOn]));
}

export function selectedTranslations(input) {
  const flags = normaliseEnglish(input), ru = new Map(), presence = new Map();
  for (const [key, group] of Object.entries(englishGroups)) {
    if (!flags[key]) continue;
    for (const [token, before, after] of group.tokens) {
      (token.startsWith('#') ? presence : ru).set(token, {before, after});
    }
  }
  return [['ru','dota_russian',ru], ['presence','richpresence_russian',presence]];
}

export function patchLanguage(source, selected) {
  const found = new Set();
  const output = source.replace(/^([ \t]*"([^"\r\n]+)"[ \t]+)"((?:\\.|[^"\\\r\n])*)"/gm, (line, prefix, token, value) => {
    const entry = selected.get(token);
    if (!entry) return line;
    if (value !== entry.before || found.has(token)) throw Error('Исходная подпись изменилась: ' + token);
    found.add(token);
    return prefix + '"' + entry.after + '"';
  });
  for (const token of selected.keys()) if (!found.has(token)) throw Error('Нет подписи в словаре: ' + token);
  return output;
}
