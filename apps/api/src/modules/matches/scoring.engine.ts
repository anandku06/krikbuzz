import { ExtrasType } from "@prisma/client";

interface DeliveryInput {
  batterRuns: number;
  extraRuns: number;
  extrasType: ExtrasType;
  isWicket: boolean;
}

interface InningsState {
  totalRuns: number;
  wickets: number;
  legalBalls: number;
}

export function calculateDelivery(
  innings: InningsState,
  delivery: DeliveryInput,
) {
  const isLegal =
    delivery.extrasType !== ExtrasType.WIDE &&
    delivery.extrasType !== ExtrasType.NO_BALL;

  const totalRuns = delivery.batterRuns + delivery.extraRuns;

  const nextInnings = {
    totalRuns: innings.totalRuns + totalRuns,
    wickets: innings.wickets + (delivery.isWicket ? 1 : 0),
    legalBalls: innings.legalBalls + (isLegal ? 1 : 0),
  };

  const overs = `${Math.floor(nextInnings.legalBalls / 6)}.${nextInnings.legalBalls % 6}`;

  const runRate =
    nextInnings.legalBalls === 0
      ? 0
      : Number(
          (nextInnings.totalRuns / (nextInnings.legalBalls / 6)).toFixed(2),
        );

  return {
    totalRuns,
    isLegal,
    nextInnings,
    overs,
    runRate,
  };
}
