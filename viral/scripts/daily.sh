#!/usr/bin/env bash
# Tâche quotidienne de la Viral Content Machine, lancée chaque matin par une session Claude planifiée.
# Tout se fait ici, pour que la session n'ait qu'une commande à lancer (moins de jetons) :
# installation, voix, vidéo du jour, contrôle, programmation chez Zernio, statistiques, sauvegarde de l'état.
# Dernière ligne : RESULTAT=OK (la session peut s'archiver) ou RESULTAT=ECHEC (elle reste ouverte pour l'utilisateur).
set -uo pipefail
cd "$(dirname "$0")/.."
export ZERNIO_API_KEY="${ZERNIO_API_KEY:-proxy-injected}"
OUT="${TMPDIR:-/tmp}/viral-daily"
mkdir -p "$OUT"
say() { echo "$*"; }
ok=1
npm ci --no-audit --no-fund --silent > "$OUT/npm.log" 2>&1 || { say "Échec : installation des dépendances (npm ci)."; echo "RESULTAT=ECHEC"; exit 1; }
SKIP_CHATTERBOX=1 bash scripts/setup-voice.sh > "$OUT/voix.log" 2>&1
# La voix du compte (Estelle) ou rien : une autre voix ne la remplace jamais en silence.
export VIRAL_VOICE_STRICT=1
voix=1
if ! .venv-pocket/bin/python -I -c "import pocket_tts, faster_whisper, scipy" > /dev/null 2>&1 || [ ! -f models/whisper/small/model.bin ]; then
  voix=0
  say "Voix Estelle indisponible ce matin : aucune vidéo fabriquée (pas d'autre voix à sa place). Installation : $(grep -v '^\s*$' "$OUT/voix.log" | tail -n 2 | tr '\n' ' ' | cut -c1-300)"
fi
mkdir -p var && cp state/seed.db var/viral.db
npm run -s viral -- facts:verify > "$OUT/faits.json" 2>&1 || say "Faits : relecture de systeme.io impossible aujourd'hui (les faits déjà vérifiés restent valables 7 jours)."
npm run -s viral -- publish:sync-remote > "$OUT/sync.json" 2>&1 || { say "Échec : Zernio injoignable."; ok=0; }
npm run -s viral -- publish:guard-facts > "$OUT/garde.json" 2>&1 && grep -q '"video"' "$OUT/garde.json" && say "Faits changés sur systeme.io : vidéo(s) retirée(s) avant publication."
if [ "$ok" = 1 ] && [ "$voix" = 1 ]; then
  # Un passage complet du cerveau central : statistiques, liens affiliés, tendances, classement et tests A/B,
  # production (autopilote : comptes, quantités, budgets), contrôle, programmation et envoi.
  npm run -s viral -- brain:run > "$OUT/jour.json" 2> "$OUT/jour.log" || { say "Échec : passage du cerveau central (voir $OUT/jour.log)."; ok=0; }
fi
npm run -s viral -- state:export > /dev/null 2>&1
git add state/seed.db data/facts > /dev/null 2>&1
if ! git diff --cached --quiet; then
  git commit -q -m "Viral : tâche quotidienne du $(date +%d/%m/%Y)" && git push -q origin HEAD:ccr-a92e76b7-88k8fk || say "État du jour non sauvegardé sur GitHub (sans gravité : Zernio garde le calendrier)."
fi
if [ -s "$OUT/jour.json" ]; then
  node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    if (r.stop) { console.log("STOP GLOBAL actif : aucune tâche lancée (control:resume pour reprendre)."); process.exit(0); }
    const fmt = (iso) => new Date(iso).toLocaleString("fr-FR", {timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short"});
    const prod = r.results.filter((x) => x && x.compte);
    const made = prod.filter((x) => x.lot || x.variante).map((x) => x.lot ? `${x.compte} : ${x.faites} faite(s), ${x.echouees} échec(s)` : `${x.compte} : variante ${x.variante} ${x.ok ? "prête" : "refusée"}`).join(" ; ") || "aucune fabriquée aujourd’hui (raisons ci-dessous)";
    const slots = (r.creneaux || []).map((c) => `${fmt(c.creneau)} (${c.statut}${c.distant ? ", " + c.distant : ""}${c.erreur ? ", " + c.erreur : ""})`).join(" ; ") || "aucun nouveau créneau";
    const pub = r.results.find((x) => x && x.agent === "publishing");
    const skipped = prod.filter((x) => x.ignore).map((x) => `${x.compte} (${x.ignore})`).join(" ; ");
    const broken = r.results.filter((x) => x && x.agent && x.ok === false).map((x) => `${x.agent} : ${x.error}`);
    console.log(`Vidéos du jour : ${made}.`);
    console.log(`Programmées : ${slots}.`);
    console.log(`Publication : ${pub?.result?.confiees ?? 0} confiée(s), ${pub?.result?.echecs ?? 0} échec(s)${skipped ? ". Ignorés : " + skipped : ""}${broken.length ? ". Agents en erreur : " + broken.join(" ; ") : ""}.`);
    const win = r.results.find((x) => x && x.result && x.result.etape && /gagnantes/.test(x.result.etape) && x.result.statuts);
    if (win) console.log(`Gagnantes : ${Object.entries(win.result.statuts).map(([k, v]) => k + " " + v).join(", ") || "aucune vidéo classée"}.`);
    if (r.alertes && r.alertes.length) console.log(`Alertes ouvertes : ${r.alertes.length} (${r.alertes.slice(0, 3).map((a) => a.source + " : " + a.message).join(" ; ")}).`);
    if (prod.some((x) => x.echouees > 0 || x.ok === false) || (pub?.result?.echecs ?? 0) > 0 || broken.length) process.exit(3);
  ' "$OUT/jour.json" || ok=0
fi
[ "$ok" = 1 ] && [ "$voix" = 1 ] && echo "RESULTAT=OK" || echo "RESULTAT=ECHEC"
