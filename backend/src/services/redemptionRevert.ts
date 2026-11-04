import type { PoolConnection } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2';

interface PriceHistoryRow extends RowDataPacket {
  id: number;
  old_cost: number | string;
  new_cost: number | string;
}

interface CostRow extends RowDataPacket {
  cost: number | string;
}

/** Margen tras el canje en que se acepta la fila de histórico del spike como suya. */
const SPIKE_MATCH_WINDOW_SECONDS = 10;

/**
 * Si el canje (`redeemedAt`) disparó el spike de precio dinámico ×1.5 Y nadie
 * volvió a canjear ese premio desde entonces (el `cost` actual sigue siendo
 * exactamente ese spike), restaura `rewards.cost` y borra la fila del histórico.
 * Si hubo canjes posteriores no toca el precio: reconstruir la cadena sería
 * impreciso. Debe llamarse dentro de la transacción de `connection`.
 *
 * @returns true si el precio se revirtió.
 */
export async function revertPriceSpike(
  connection: PoolConnection,
  childId: number,
  rewardId: string,
  redeemedAt: Date | string
): Promise<boolean> {
  const [histRows] = await connection.execute<PriceHistoryRow[]>(
    `SELECT id, old_cost, new_cost FROM reward_price_history
      WHERE reward_id = ? AND child_id = ? AND reason = 'high_redemption'
        AND created_at BETWEEN ? AND DATE_ADD(?, INTERVAL ${SPIKE_MATCH_WINDOW_SECONDS} SECOND)
      ORDER BY created_at DESC LIMIT 1`,
    [rewardId, childId, redeemedAt, redeemedAt]
  );
  const hist = histRows[0];
  if (!hist) return false;

  const [curRows] = await connection.execute<CostRow[]>(
    `SELECT cost FROM rewards WHERE id = ? AND child_id = ?`,
    [rewardId, childId]
  );
  if (Number(curRows[0]?.cost) !== Number(hist.new_cost)) return false;

  await connection.execute(
    `UPDATE rewards SET cost = ?, price_trend = 'down', last_price_change = NOW() WHERE id = ? AND child_id = ?`,
    [hist.old_cost, rewardId, childId]
  );
  await connection.execute(`DELETE FROM reward_price_history WHERE id = ?`, [hist.id]);
  return true;
}
