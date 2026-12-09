import type { Routine } from "../types/workout";

export function createDefaultRoutines(): Routine[] {
  const now = new Date().toISOString();
  return [
    {
      id: "preset_euddeum_20",
      name: "심으뜸 20분 빌드업",
      order: 0,
      updatedAt: now,
      blocks: [
        { level: 4, minutes: 2, seconds: 0 },
        { level: 6, minutes: 2, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 },
        { level: 8, minutes: 2, seconds: 0 },
        { level: 5, minutes: 1, seconds: 0 },
        { level: 8, minutes: 2, seconds: 0 },
        { level: 5, minutes: 1, seconds: 0 },
        { level: 9, minutes: 2, seconds: 0 },
        { level: 5, minutes: 1, seconds: 0 },
        { level: 10, minutes: 2, seconds: 0 },
        { level: 5, minutes: 1, seconds: 0 },
        { level: 11, minutes: 2, seconds: 0 },
        { level: 5, minutes: 1, seconds: 0 }
      ]
    },
    {
      id: "preset_euddeum_30",
      name: "심으뜸 30분 인터벌",
      order: 1,
      updatedAt: now,
      blocks: [
        { level: 4, minutes: 2, seconds: 0 },
        { level: 6, minutes: 3, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 },
        { level: 7, minutes: 3, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 },
        { level: 8, minutes: 3, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 },
        { level: 9, minutes: 3, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 },
        { level: 10, minutes: 3, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 },
        { level: 10, minutes: 5, seconds: 0 },
        { level: 6, minutes: 1, seconds: 0 },
        { level: 5, minutes: 1, seconds: 0 },
        { level: 4, minutes: 1, seconds: 0 }
      ]
    },
    {
      id: "default_pyramid",
      name: "기본 피라미드 15분",
      order: 2,
      updatedAt: now,
      blocks: [
        { level: 5, minutes: 3, seconds: 0 },
        { level: 8, minutes: 3, seconds: 0 },
        { level: 11, minutes: 3, seconds: 0 },
        { level: 8, minutes: 3, seconds: 0 },
        { level: 4, minutes: 3, seconds: 0 }
      ]
    },
    {
      id: "default_hiit",
      name: "고강도 인터벌 12분",
      order: 3,
      updatedAt: now,
      blocks: [
        { level: 5, minutes: 2, seconds: 0 },
        { level: 13, minutes: 1, seconds: 0 },
        { level: 6, minutes: 1, seconds: 30 },
        { level: 14, minutes: 1, seconds: 0 },
        { level: 6, minutes: 1, seconds: 30 },
        { level: 15, minutes: 1, seconds: 0 },
        { level: 5, minutes: 2, seconds: 0 },
        { level: 4, minutes: 2, seconds: 0 }
      ]
    }
  ];
}
