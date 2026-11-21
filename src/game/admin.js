const MANAGE_GUILD = 32n;
const ADMINISTRATOR = 8n;

export async function permission(db,guild,user,discordPermissions) {
  if ((BigInt(discordPermissions ?? "0") & (MANAGE_GUILD | ADMINISTRATOR)) !== 0n) return "administrator";
  const roles = await db.prepare("SELECT role FROM administrative_roles WHERE guild_id=? AND user_id=?")
    .bind(guild,user).all();
  if (roles.results.some(row => row.role === "administrator")) return "administrator";
  return roles.results.some(row => row.role === "sponsor") ? "sponsor" : null;
}

export function audit(db,guild,actor,action,detail,id = crypto.randomUUID(),now = Date.now()) {
  return db.prepare("INSERT INTO administrative_audit_logs VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING")
    .bind(id,guild,actor,action,JSON.stringify(detail),now);
}

export const mayManage = (role,user,event) => role === "administrator" || (role === "sponsor" && event.owner === user);
