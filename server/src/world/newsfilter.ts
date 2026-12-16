// What is left out of the news feed, country news, breaking and scoring:
// sport, entertainment / celebrity / culture, and history, anniversaries and
// reference pages. An attack or deadly accident at a stadium, concert, museum
// or memorial stays: a hard event in the headline overrides the first two, and
// a fresh attack overrides the third.
const words = (list: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}])`, 'iu');

const SPORT = words([
  // competitions and bodies
  'premier league', 'champions league', 'europa league', 'conference league', 'la ?liga', 'serie a', 'bundesliga', 'ligue 1', 'nfl', 'nba', 'wnba', 'nhl', 'mlb',
  'mls', 'ncaa', 'ufc', 'mma', 'wwe', 'fifa', 'uefa', 'concacaf', 'afcon', 'ipl', 'icc (?:men|women|world|t20|champions)\\p{L}*', 'formula (?:1|one|e)', 'f1(?! visa)', 'motogp', 'nascar',
  'grand prix', 'world cup', 'super bowl', 'stanley cup', 'ryder cup', 'davis cup', 'asia cup', 'asian games', 'commonwealth games', 'super league',
  'olympic(?:s|\\s+(?:games|champions?|medal\\p{L}*|gold|silver|bronze|team|qualif\\p{L}*))?', 'paralympic\\p{L}*', 'six nations', 'grand slam', 'wimbledon', 'roland garros',
  // games
  'football(?:er|ers)?', 'soccer', 'futsal', 'basketball', 'baseball', 'softball', 'cricket(?:er|ers)?', 'rugby', 'tennis', 'volleyball', 'hockey', 'handball', 'badminton',
  'golf(?:er|ers)?(?! (?:club|resort|course))', 'boxing', 'boxer', 'wrestling', 'wrestlers?', 'judo', 'karate', 'taekwondo', 'cyclist', 'marathon(?! (?:talks|session|meeting|negotiat|hearing|summit))', 'triathlon', 'gymnast\\p{L}*', 'figure skating', 'swimming championships?',
  'chess', 'e-?sports', 'bowl game', 'horse racing', 'skiing', 'snowboard\\p{L}*', 'sailing regatta',
  // words of the trade
  'playoffs?', 'play-offs?', 'transfer window', 'strikers?(?! (?:block|picket|demand|march|clash|defy|return|walk)\\p{L}*)', 'midfielders?', 'goalkeepers?', 'quarterbacks?', 'linebackers?', 'touchdowns?', 'innings', 'wickets?', 'odis?', 't20i?s?', 'knockout stage',
  'semi-?finals?', 'quarter-?finals?', 'hat-?tricks?', 'head coach', 'starting xi', 'lineups?', 'line-ups', 'friendly match', 'qualifiers?', 'matchday', 'match report', 'full-time', 'clean sheet',
  'player ratings', 'game report', 'live game', 'play-by-play', 'career-high', '\\p{L}+ cup (?:clash|double|final|tie|match|group|draw)', 'on penalties', 'match against', 'clausura', 'apertura title', 'psg', 'gold medals?', 'silver medals?', 'bronze medals?', 'medall?ists?', 'world championships?', 'championship (?:game|match|title|final)', 'title race', 'relegation', 'loan move', 'sportsbook',
  'betting odds', 'bout(?! of)', 'pole position', 'point guard', 'free agency', 'draft pick', 'national team', 'coach of the year', 'athletics', 'sports?',
  // clubs often named alone
  'real madrid', 'fc barcelona', 'bar[cç]a', 'bayern munich', 'juventus', 'man(?:chester)? (?:united|utd|city)', 'arsenal (?:fc|win|wins|beat|boss|fans)', 'chelsea fc', 'tottenham', 'liverpool fc', 'besiktas', 'fenerbahce', 'galatasaray',
  'lakers', 'celtics', 'knicks', 'mavericks', 'warriors vs', 'yankees', 'dodgers', 'red sox', 'packers', 'steelers', 'cowboys vs',
]);
// "Sporting" figures: "beat Sri Lanka by five wickets", "win 3-1", "Besiktas vs Hapoel".
const SPORT_SCORE =
  /(?<![\p{L}])(?:beat|beats|defeats?|defeated|edge|edges|thrash\p{L}*|draws? with|held by|wins?|won|lose|loses|lost)\b[^.]{0,40}?(?<![\d-])\d{1,3}\s?[-–]\s?\d{1,3}(?![\d%]|\s?(?:percent|per cent|year|vote))|(?<![\p{L}])takes \d{1,2}-\d{1,3}(?!\d)|\p{Lu}[\p{L}.'’ -]{2,30}\s(?:vs\.?|v\.?)\s\p{Lu}[\p{L}.'’ -]{2,30}(?:\s(?:match|live|prediction|preview|highlights|score|final|friendly)|$)/u;
// Court cases ("Trump v. Slaughter") are not matches.
const COURT_CASE = /court|lawsuit|ruling|judge|plaintiff|\sv\.\s|senate|\bhouse\b|parliament|council|\bbill\b|vote|election|referendum/i;

const ENTERTAINMENT = words([
  'oscars?(?! (?:arias|piastri|de|romero))', 'academy awards?', 'grammys?', 'emmys?', 'golden globes?', 'bafta', 'cannes film', 'film festival', 'eurovision', 'box office', 'blockbuster',
  'movies?', 'film (?:critic|maker|makers|director|industry|star|review|adaptation)', 'filmmakers?', 'new film', 'short film', 'biopic', 'sequel', 'sitcom', 'k-?pop', 'k-?drama', 'anime', 'manga', 'cosplay',
  'tv (?:series|show|drama)', 'drama series', 'new season', 'season (?:finale|premiere)', 'series premiere', 'docuseries', 'miniseries', 'reality show', 'soap opera', 'talk show',
  'celebrit\\p{L}*', '(?<!state |bad |armed |threat |political |regional |external |global |key |foreign )actors?', 'actress\\p{L}*', 'singers?', 'rappers?', 'pop stars?', 'popstar', 'rock band', 'boy band', 'girl group', 'apple music', 'spotify', 'mp3', '(?:folk|love|pop|hit) songs?', 'contestants?', 'castmates', 'star of (?:the|tv|\\p{L}+) \\p{L}+', 'new album', 'debut album', 'concert tour', 'world tour', 'music video', 'hit song', 'music festival',
  'fashion week', 'red carpet', 'supermodel', 'beauty (?:queen|pageant)', 'miss (?:universe|world)', 'influencers?', 'horoscope', 'crossword', 'quiz', 'podcast', 'video games?', 'gaming console',
  'recipe', 'michelin', 'chefs', 'cookbook', 'wine tasting', 'food festival', 'things to do', 'best places to', 'travel guide', 'art exhibition', 'exhibition opens', 'art gallery', 'book review', 'best books', 'novelist',
  'theatre review', 'opera house', 'ballet', 'orchestra', 'playwright', 'comedian', 'royal baby', 'lottery results?', 'zodiac', 'cinema\\p{L}*', 'bollywood', 'nollywood', 'hollywood', 'netflix series',
]);

const HISTORY = words([
  '\\d+ years (?:on|later|ago|after|since)', '(?:one|two|three|five|ten|twenty|fifty|\\d+)(?:-|\\s)year anniversary', '(?:a|two|three|four|five|several) (?:decades?|centur(?:y|ies)) (?:on|later|ago|after|since)',
  'anniversar(?:y|ies)', 'commemorat\\p{L}*', 'on this day', 'this day in', 'today in history', 'history of', 'looking back', 'a look back', 'retrospective', 'remembrance day', 'centenary', 'bicentenary',
  'archaeolog\\p{L}*', 'unearthed', 'ancient', 'medieval', 'bronze age', 'iron age', 'dinosaurs?', 'fossils?', 'obituary', 'memoirs?',
]);
// "El Mozote Massacre: 45 years of impunity", "Air Afrique 1961-2002".
const SPAN_OF_YEARS = /:\s*\d+ years\b|(?<!\d)1[89]\d\d\s?[-–]\s?(?:19|20)?\d\d(?!\d)/i;
const REFERENCE_SOURCE = /^(?:britannica|encyclop|wikipedia|history\.com|legacy$|legacy\.com|uefa|espn|goal\.com|besoccer|dazn|cricbuzz|sofascore|fanduel|box office mojo|tnt sports|nfhs network|on3$|formula 1|sky sports|bbc sport|yahoo sports|ndtv sports|bleacher|sport|tod$|懂球帝|karlobag)|\bsports?\b/i;

// A hard event: people killed or hurt, or an unmistakable attack or disaster.
const CASUALTY = /(?<![\p{L}])(?:kill(?:s|ed|ing)?|dead|die[sd]?|deaths?|wounded|casualt\p{L}*|shot dead|hostages?)(?![\p{L}])/iu;
const HARD = /(?<![\p{L}])(?:explosions?|bomb(?:s|ed|ing|ings|er)?|gunm[ae]n|shooting|stabb\p{L}*|stampede|crush|(?:roof|stand|stadium|stage) collapse\p{L}*|terror\p{L}*|air ?strikes?|missiles?|drones?|riots?|arson|opens? fire|opened fire|suicide bomb\p{L}*|massacre)(?![\p{L}])/iu;
// "Fire" and "attack" alone are sport words ("fires Barca to win").
const FRESH_ATTACK = /(?<![\p{L}])(?:gunm[ae]n|open(?:s|ed) fire|suicide bomb\p{L}*|bomb(?:ing)? (?:hits|kills|at)|air ?strikes?|missile|drone)(?![\p{L}])/iu;
const FIGURATIVE = /(?:bomb|bombs|shooting|missile|drone)s? (?:guard|goal|shot|percentage|star)|\d+% shooting|shooting (?:star|for|guard)/i;

export type OffTopic = 'sport' | 'entertainment' | 'history';

/** Why a headline is not world news, or null when it is. `source` adds reference and sport sites. */
export function offTopicKind(title: string, source = ''): OffTopic | null {
  const t = title.replace(/\s+/g, ' ');
  const hard = !FIGURATIVE.test(t) && HARD.test(t);
  // "Actor dies at 87" is an obituary, not a casualty.
  const deadly = CASUALTY.test(t.replace(/(?<![\p{L}])(?:dies|dead|died|death) (?:at|aged) (?:the age of )?\d+/giu, ' '));
  if ((HISTORY.test(t) || SPAN_OF_YEARS.test(t)) && !(FRESH_ATTACK.test(t) && deadly && !/\d+ years|anniversary of/i.test(t))) return 'history';
  if (hard || deadly) return null;
  if (REFERENCE_SOURCE.test(source)) return /britannica|encyclop|wikipedia|history|legacy/i.test(source) ? 'history' : 'sport';
  if (SPORT.test(t) || (SPORT_SCORE.test(t) && !COURT_CASE.test(t))) return 'sport';
  if (ENTERTAINMENT.test(t)) return 'entertainment';
  return null;
}

export const isOffTopic = (title: string, source = '', _body = ''): boolean => offTopicKind(title, source) !== null;
