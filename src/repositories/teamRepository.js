/** team 테이블 쿼리 (대전의 판별 팀: 판마다 RED / BLUE) */
function createTeamRepository(db) {
  const stmts = {
    insert: db.prepare('INSERT OR IGNORE INTO team (match_id, game_no, side) VALUES (?, ?, ?)'),
    findByMatchAndGame: db.prepare('SELECT * FROM team WHERE match_id = ? AND game_no = ?'),
    findAllByMatch: db.prepare('SELECT * FROM team WHERE match_id = ? ORDER BY game_no, side'),
  };

  return {
    /** 이미 있으면 그대로 둔다. */
    insert: (matchId, side, gameNo = 1) => stmts.insert.run(matchId, gameNo, side),
    findByMatchAndGame: (matchId, gameNo) => stmts.findByMatchAndGame.all(matchId, gameNo),
    findAllByMatch: (matchId) => stmts.findAllByMatch.all(matchId),
  };
}

module.exports = { createTeamRepository };
