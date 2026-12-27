import { prisma } from "../../config/database";
import { PredictionBucket } from "@prisma/client";

export function bucketFromString(bucket: "0-5" | "6-10" | "11+") {
  if (bucket === "0-5") return PredictionBucket.ZERO_TO_FIVE;
  if (bucket === "6-10") return PredictionBucket.SIX_TO_TEN;
  return PredictionBucket.ELEVEN_PLUS;
}

export function bucketToString(bucket: PredictionBucket) {
  if (bucket === PredictionBucket.ZERO_TO_FIVE) return "0-5";
  if (bucket === PredictionBucket.SIX_TO_TEN) return "6-10";
  return "11+";
}
