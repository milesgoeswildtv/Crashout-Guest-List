export function totals(db,guild,id) {
  return db.prepare(`WITH results AS (SELECT * FROM ranked_results WHERE guild_id=? AND (a=? OR b=?))
    SELECT count(*) AS played,coalesce(sum(winner=?),0) AS wins,coalesce(sum(winner<>?),0) AS losses,
    coalesce(sum(winner IS NULL),0) AS draws,coalesce(sum(winner=? AND reason='knockout'),0) AS knockouts,
    (SELECT count(*) FROM tournament_entries e JOIN tournaments t ON t.id=e.tournament_id
      WHERE t.guild_id=? AND e.player_id=? AND t.started_at IS NOT NULL) AS appearances,
    (SELECT count(*) FROM tournament_placements p JOIN tournaments t ON t.id=p.tournament_id
      WHERE t.guild_id=? AND p.player_id=? AND place=1) AS crowns,
    (SELECT coalesce(sum(delta),0) FROM currency_transactions WHERE player_id=? AND delta>0
      AND reason NOT IN ('wager_refund','tournament_refund','wager_win')) AS earned
    FROM results`).bind(guild,id,id,id,id,id,guild,id,guild,id,id).first();
}

export async function history(db,guild,id,active = false) {
  return (await db.prepare(`SELECT id,a,b,winner,reason,state,mode,created_at FROM fights WHERE guild_id=? AND (a=? OR b=?)
    AND state IN (${active ? "'pending','active'" : "'finished','cancelled','declined'"})
    ${active ? "" : "UNION ALL SELECT id,challenger_id,opponent_id,winner_id,'legacy','finished','legacy',1000*unixepoch(created_at) FROM matches WHERE guild_id=? AND (challenger_id=? OR opponent_id=?)"}
    ORDER BY created_at DESC LIMIT 10`).bind(...(active ? [guild,id,id] : [guild,id,id,guild,id,id])).all()).results;
}

export async function rivalry(db,guild,a,b) {
  const {results} = await db.prepare(`SELECT winner,finished_at,id FROM competitive_results WHERE guild_id=?
    AND min(a,b)=min(?,?) AND max(a,b)=max(?,?) ORDER BY finished_at DESC,id DESC`).bind(guild,a,b,a,b).all();
  const last = results[0];
  const firstBreak = last?.winner ? results.findIndex(match => match.winner !== last.winner) : 0;
  return {
    encounters:results.length,wins:results.filter(match => match.winner===a).length,
    losses:results.filter(match => match.winner===b).length,draws:results.filter(match => !match.winner).length,
    last,streak:firstBreak===-1 ? results.length : firstBreak
  };
}

export const rankingMetrics = ["wins","rate","crowns","reputation","streak","played"];

export async function leaderboard(db,guild,metric) {
  if (!rankingMetrics.includes(metric)) metric = "wins";
  return (await db.prepare(`WITH results AS (
      SELECT a AS player,winner,finished_at,id FROM ranked_results WHERE guild_id=?
      UNION ALL SELECT b,winner,finished_at,id FROM ranked_results WHERE guild_id=?
    ), ordered AS (
      SELECT *,row_number() OVER (PARTITION BY player ORDER BY finished_at DESC,id DESC) AS seq FROM results
    ), stats AS (
      SELECT player,count(*) AS played,coalesce(sum(winner=player),0) AS wins,
        coalesce(sum(winner=player),0)*100.0/count(*) AS rate,
        coalesce(min(CASE WHEN winner IS NOT player THEN seq END)-1,count(*)) AS streak
      FROM ordered GROUP BY player
    ), titles AS (
      SELECT player_id,count(*) AS crowns FROM tournament_placements p JOIN tournaments t ON t.id=p.tournament_id
      WHERE t.guild_id=? AND place=1 GROUP BY player_id
    ), ranked AS (
      SELECT p.discord_id,p.display_name,s.played,s.wins,s.rate,s.streak,coalesce(t.crowns,0) AS crowns,
        s.wins*3+(s.played-s.wins)+coalesce(t.crowns,0)*10 AS reputation
      FROM stats s JOIN players p ON p.discord_id=s.player LEFT JOIN titles t ON t.player_id=s.player WHERE p.moderated=0
    ) SELECT * FROM ranked ${metric==="rate" ? "WHERE played>=5" : ""}
    ORDER BY ${metric} DESC,wins DESC,discord_id LIMIT 10`).bind(guild,guild,guild).all()).results;
}

export async function featured(db,guild,day) {
  return db.prepare(`SELECT f.id,f.a,f.b,f.winner FROM featured_fights d JOIN fights f ON f.id=d.fight_id
    WHERE d.guild_id=? AND d.day=?`).bind(guild,day).first();
}
