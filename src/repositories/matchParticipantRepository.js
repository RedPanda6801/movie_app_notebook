/**
 * 참가자 행은 판별 팀마다 하나씩 있을 수 있다. (UNIQUE: match_id + guild_member_id + team_id)
 * 봇이 참가 · 포지션 · 팀 등록 · 셔플에 쓰는 '기본 행'은 팀 미정이거나 **작업 중인 판**의 팀에 속한 행이다.
 *   작업 중인 판 = MIN(current_game_no + 1, game_count)
 *   - 모집 중(current_game_no = 0): 1판
 *   - 진행 중: 다음 판 (셔플은 다음 판 팀을 바꾼다). 마지막 판이 시작되었으면 마지막 판.
 * 이미 시작한 판의 팀 행은 [판 시작] 때 고정되어, [대전 기록]이 그 행으로 기록한다.
 */
const BASE_ROW = (alias) =>
  `(${alias}.team_id IS NULL OR ${alias}.team_id IN (
     SELECT t.id FROM team t JOIN match m ON m.id = t.match_id
      WHERE t.match_id = ${alias}.match_id AND t.game_no = MIN(m.current_game_no + 1, m.game_count)))`;

/** match_participant 테이블 쿼리 */
function createMatchParticipantRepository(db) {
  const stmts = {
    findByMatchWithDetails: db.prepare(`
      SELECT mp.*, t.side, a.discord_user_id, gm.display_name
        FROM match_participant mp
        JOIN guild_member gm ON gm.id = mp.guild_member_id
        JOIN account a ON a.id = gm.account_id
        LEFT JOIN team t ON t.id = mp.team_id
       WHERE mp.match_id = ? AND ${BASE_ROW('mp')}
       ORDER BY mp.joined_at, mp.id`),
    findByMatchAndGameWithDetails: db.prepare(`
      SELECT mp.*, t.side, a.discord_user_id, gm.display_name
        FROM match_participant mp
        JOIN team t ON t.id = mp.team_id
        JOIN guild_member gm ON gm.id = mp.guild_member_id
        JOIN account a ON a.id = gm.account_id
       WHERE mp.match_id = ? AND t.game_no = ?
       ORDER BY mp.joined_at, mp.id`),
    copyToTeam: db.prepare(`
      INSERT OR IGNORE INTO match_participant
            (match_id, guild_member_id, team_id, position, is_team_locked, joined_at, game_name)
      SELECT match_id, guild_member_id, ?, position, is_team_locked, joined_at, game_name
        FROM match_participant WHERE id = ?`),
    countByMatch: db.prepare(`SELECT COUNT(*) AS n FROM match_participant mp WHERE mp.match_id = ? AND ${BASE_ROW('mp')}`),
    countLockedByTeam: db.prepare(
      'SELECT COUNT(*) AS n FROM match_participant WHERE team_id = ? AND is_team_locked = 1',
    ),
    findByMatchAndMember: db.prepare(
      `SELECT * FROM match_participant mp WHERE mp.match_id = ? AND mp.guild_member_id = ? AND ${BASE_ROW('mp')}`,
    ),
    findActiveByMember: db.prepare(`
      SELECT mp.*, m.status AS match_status
        FROM match_participant mp
        JOIN match m ON m.id = mp.match_id
       WHERE mp.guild_member_id = ? AND m.status IN ('RECRUITING', 'IN_PROGRESS') AND ${BASE_ROW('mp')}`),
    insert: db.prepare(
      'INSERT INTO match_participant (match_id, guild_member_id, game_name) VALUES (?, ?, ?)',
    ),
    delete: db.prepare('DELETE FROM match_participant WHERE id = ?'),
    updatePosition: db.prepare('UPDATE match_participant SET position = ? WHERE id = ?'),
    updateGameName: db.prepare('UPDATE match_participant SET game_name = ? WHERE id = ?'),
    lockTeam: db.prepare('UPDATE match_participant SET team_id = ?, is_team_locked = 1 WHERE id = ?'),
    unlockTeam: db.prepare(
      'UPDATE match_participant SET team_id = NULL, is_team_locked = 0 WHERE id = ?',
    ),
    assignTeam: db.prepare('UPDATE match_participant SET team_id = ? WHERE id = ?'),
    resetShuffledByMatch: db.prepare(
      `UPDATE match_participant SET team_id = NULL
        WHERE match_id = ? AND is_team_locked = 0 AND ${BASE_ROW('match_participant')}`,
    ),
  };

  return {
    /** 참가자 + 팀(side) + 디스코드 사용자 ID + 표시 이름 */
    findByMatchWithDetails: (matchId) => stmts.findByMatchWithDetails.all(matchId),
    /** 특정 판의 팀에 속한 참가자 행 (그 판의 팀 구성) */
    findByMatchAndGameWithDetails: (matchId, gameNo) => stmts.findByMatchAndGameWithDetails.all(matchId, gameNo),
    /** 참가자 행을 다른 판의 팀으로 복사한다. (이미 있으면 그대로) */
    copyToTeam: (id, teamId) => stmts.copyToTeam.run(teamId, id),
    countByMatch: (matchId) => stmts.countByMatch.get(matchId).n,
    countLockedByTeam: (teamId) => stmts.countLockedByTeam.get(teamId).n,
    findByMatchAndMember: (matchId, guildMemberId) =>
      stmts.findByMatchAndMember.get(matchId, guildMemberId) || null,
    /** 모집 중/진행 중인 대전에 참가한 기록 */
    findActiveByMember: (guildMemberId) => stmts.findActiveByMember.get(guildMemberId) || null,
    insert: (matchId, guildMemberId, gameName = null) =>
      Number(stmts.insert.run(matchId, guildMemberId, gameName).lastInsertRowid),
    delete: (id) => stmts.delete.run(id),
    updatePosition: (id, position) => stmts.updatePosition.run(position, id),
    updateGameName: (id, gameName) => stmts.updateGameName.run(gameName, id),
    lockTeam: (id, teamId) => stmts.lockTeam.run(teamId, id),
    unlockTeam: (id) => stmts.unlockTeam.run(id),
    assignTeam: (id, teamId) => stmts.assignTeam.run(teamId, id),
    /** 셔플로 배정된 팀(직접 등록자 제외)을 초기화한다. */
    resetShuffledByMatch: (matchId) => stmts.resetShuffledByMatch.run(matchId),
  };
}

module.exports = { createMatchParticipantRepository };
