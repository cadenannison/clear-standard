// Generated from web/src/lib/router.ts by ios/scripts/sync-router.mjs. Do not edit.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SCENARIO_LABEL = void 0;
exports.routeQuestion = routeQuestion;
const has = (q, ...all) => all.every((re) => re.test(q));
const words = (list) => new Set(list.split(/\s+/));
// Grammar words that do not change which experiment is being asked about.
const COMMON = words(`a an the is are am was were be been being do does did has have had will would could can should
  shall may might we our us i you they it its this that these those there here what why how when if happen happens
  to of in on at for from by with without over and or so then just keep keeps about impact effect affect look tell me
  show please going get clinic`);
const QUARTER = /\b((over|for) )?(the )?((next|past|last) )?((three|3) months|90 days|quarter)\b/g;
// "SARAH" stands for the one employee the departure experiment models.
const SARAH_LEAVES = [
    /\b(fir(e|es|ed|ing)|terminat\w*|dismiss\w*|los(e|es|ing|t)|remov(e|es|ed|ing)|without|replac(e|es|ed|ing)|la(y|ys|id|ying) off) (our |the |nurse |rn )*SARAH\b/,
    /\blet(s|ting)? (our |the |nurse |rn )*SARAH go\b(?! (home|early|on|to)\b)/,
    /\b(let(ting)? go of|departure of|resignation of|loss of|exit of) SARAH\b/,
    /\bSARAH (departure|resignation|exit|termination)\b/,
    /\bSARAH( (just|has|had|is|was|gets|got|been|being|will|would|might|may|decides|decided|to|going|about|suddenly))* (quit\w*|resign\w*|retir\w*|leav(es|e|ing)|left|gone|fired|terminated|laid off|let go|no longer|(gave|gives|put in|puts in|handed in) (her )?(notice|resignation))\b(?! (early|for lunch|the room))/,
];
const SUPPLY = /\b(suppl(y|ies)|consumables?|inventory|reorder\w*|par levels?|preference cards?|waste[ds]?)\b/;
const CAMERA = /\b(cameras?|telemetry|computer vision|cv|sensors?)\b/;
const RULES = [
    {
        id: "vending_machine",
        about: (q) => /\bvending\b/.test(q) || has(q, /\b(sell\w*|sold)\b/, /\b(parts?|implants?|instruments?|surgical suppl\w*)\b/, /\b(patients?|lobby)\b/),
        horizon: QUARTER,
        words: words(`vending machine machines lobby sell sells selling sold surgical part parts implant implants
      instrument instruments supply supplies patient patients revenue money earn make change changes install put add
      place buy set up use`),
    },
    {
        id: "fire_sarah",
        about: (q) => SARAH_LEAVES.some((re) => re.test(q)),
        horizon: QUARTER,
        words: words(`SARAH nurse rn circulator her she let lets letting go fire fires fired firing terminate terminated
      terminating termination dismiss dismissed dismissing lose loses losing lost loss remove removes removed removing
      replace replaced replacing lay lays laid laying off quit quits quitting resign resigns resigned resignation
      retire retires retired retiring leave leaves leaving left gone no longer gave gives put puts handed notice
      departure exit decides decided suddenly yesterday today gets got break breaks next month operational operations financial revenue cost costs
      team cover handle`),
    },
    {
        id: "add_staff_10pct",
        about: (q) => has(q, /\b(nurs(e|es|ing)|rns?|circulators?|staff(ing)?|sterile (processing )?tech\w*)\b/) &&
            has(q, /\b(increas\w*|add(s|ed|ing)?|hir(e|es|ed|ing)|more|extra|additional|boost\w*|expand\w*|grow\w*)\b|\b10%/),
        horizon: QUARTER,
        words: words(`nurse nurses nursing rn rns circulator circulators staff staffing headcount team sterile processing
      tech techs technician technicians help helps worth increase increases increased increasing add adds added adding hire hires hired
      hiring more extra additional another boost expand grow bring onboard recruit planning plan operating room 10%`),
    },
    {
        id: "cv_supply_savings",
        about: (q) => has(q, CAMERA, SUPPLY) ||
            /\bpreference cards?\b/.test(q) ||
            has(q, /\bauto(matic\w*|mat(e|ed|ing|ion))?\b/, SUPPLY) ||
            has(q, /\b(suppl(y|ies)|consumables?)\b/, /\b(waste[ds]?|savings?|save|costs?|spend(ing)?)\b/),
        horizon: /\b((over|for) )?(the )?(next )?(18|eighteen) (months|mo)\b/g,
        words: words(`camera cameras telemetry computer vision cv sensor sensors surgical supply supplies consumable
      consumables inventory reorder reorders reordering orders par level levels preference card cards waste wasted
      savings save saving cost costs spend spending auto automatic automatically automate automated automating
      automation adjust adjusts adjusted adjusting tune tunes tuning update updates updating reduce reduces reducing
      cut cuts cutting lower lowers lowering let lets use uses using allow allows turn apply enable track much`),
    },
    {
        id: "or3_bottleneck",
        about: (q) => has(q, /\bor3\b|\borthop(a)?edic\w*|\bortho\b|\bafternoons?\b/, /\b(late|lateness|delay\w*|behind|bottleneck\w*|overrun\w*|running (over|long)|slow\w*|on time|backed up)\b/) ||
            has(q, /\bpast (three|3) months\b/, /\b(late|delay\w*|gone (well|wrong)|went (well|wrong))\b/),
        horizon: QUARTER,
        words: words(`or3 ortho orthopedic orthopaedic orthopedics orthopaedics afternoon afternoons case cases surgery
      surgeries procedure procedures run runs running late lateness delay delays delayed behind schedule bottleneck
      bottlenecks overrun overruns overrunning slow slower time backed up long start starts starting gone went go well
      wrong not always often still cause causes causing reason reasons fix reduce solve stop cut address prevent raise
      increase stock investigate understand improve avoid eliminate speed shorten see know find par level sku 007
      arthroscopy tray trays auto reorder`),
    },
];
function normalize(text) {
    return text
        .toLowerCase()
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\ud800-\udfff]/g, "") // emoji
        .replace(/n't\b/g, " not")
        .replace(/'re\b/g, " are")
        .replace(/\bemp-014\b|\bsarah( chen)?\b/g, "SARAH")
        .replace(/SARAH \(SARAH\)/g, "SARAH")
        .replace(/'s\b/g, "")
        .replace(/\b(or[ -]?3|(operating )?room (3|three))\b/g, "or3")
        .replace(/\b(10 ?(%|percent)|ten percent)/g, "10%")
        .replace(/[^a-z0-9%]+/gi, " ")
        .trim();
}
function routeQuestion(text) {
    const q = normalize(text);
    const accountsFor = (r) => (r.horizon ? q.replace(r.horizon, " ") : q).split(" ").every((w) => !w || COMMON.has(w) || r.words.has(w));
    return RULES.find((r) => r.about(q) && accountsFor(r))?.id ?? null;
}
/** Short chip labels for the five scenarios. */
exports.SCENARIO_LABEL = {
    or3_bottleneck: "Why is OR-3 running late?",
    fire_sarah: "Impact of losing Sarah Chen",
    add_staff_10pct: "+10% OR nursing staff",
    cv_supply_savings: "Cameras tune supply orders (18 mo)",
    vending_machine: "Lobby vending machine 🙃",
};
