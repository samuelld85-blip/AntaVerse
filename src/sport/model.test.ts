import { beforeEach, describe, expect, it, vi } from "vitest";
import { exercises, searchExercises } from "./catalog";
import {
  configsForRecommendedWorkout,
  recommendedWorkouts,
  recommendedWorkoutsFor,
  workoutDurations,
} from "./recommended-workouts";
import {
  adaptLoadForEquipmentChange,
  completeSet,
  configKey,
  createEntry,
  createSession,
  defaultConfig,
  defaultFreeConfig,
  emptyStore,
  equipmentWithGripLabel,
  finishSession,
  lastConfigForExercise,
  loadStore,
  nextConfigForFeedback,
  RESTORE_BACKUP_KEY,
  saveStore,
  STORAGE_KEY,
  storeSchema,
} from "./model";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});
describe("sport training log", () => {
  it("splits a barbell load into 2.5 kg dumbbell increments", () => {
    expect(adaptLoadForEquipmentChange(50, "barbell", "dumbbell")).toBe(25);
    expect(adaptLoadForEquipmentChange(65, "barbell", "dumbbell")).toBe(32.5);
    expect(adaptLoadForEquipmentChange(65, "dumbbell", "barbell")).toBe(65);
  });
  it("snapshots each performed set and never counts beyond the target", () => {
    let entry = createEntry({ ...defaultConfig("bench-press"), sets: 2, loadKg: 40 });
    entry = completeSet(entry);
    entry = { ...entry, config: { ...entry.config, loadKg: 20, reps: 10, equipment: "dumbbell" } };
    entry = completeSet(entry);
    expect(entry.finished).toBe(true);
    expect(entry.completedSets.map((s) => [s.loadKg, s.reps, s.equipment])).toEqual([
      [40, 10, "barbell"],
      [20, 10, "dumbbell"],
    ]);
    expect(completeSet(entry)).toBe(entry);
  });
  it("records the pulley grip on cable sets only and keeps it for the next session", () => {
    let entry = createEntry({ ...defaultConfig("cable-row"), sets: 2, grip: "v-bar" });
    entry = completeSet(entry, "2026-09-07T10:00:00.000Z");
    entry = { ...entry, config: { ...entry.config, equipment: "machine" } };
    entry = completeSet(entry, "2026-09-07T10:03:00.000Z");
    expect(entry.completedSets.map((s) => s.grip)).toEqual(["v-bar", undefined]);
    expect(equipmentWithGripLabel(entry.completedSets[0]!)).toBe("Poulie · Barre V");
    expect(equipmentWithGripLabel(entry.completedSets[1]!)).toBe("Machine");

    const session = finishSession({ ...createSession("pull"), exercises: [entry] });
    const parsed = storeSchema.parse({ ...emptyStore(), history: [session] });
    expect(parsed.history[0]!.exercises[0]!.completedSets[0]!.grip).toBe("v-bar");
    expect(lastConfigForExercise(parsed.history, "cable-row")?.grip).toBe("v-bar");
    expect(configKey({ ...entry.config, grip: "rope" })).not.toBe(configKey(entry.config));
  });
  it("still reads carnets saved before the pulley grip existed", () => {
    const entry = completeSet(createEntry(defaultConfig("cable-row")), "2026-09-07T10:00:00.000Z");
    const session = finishSession({ ...createSession("pull"), exercises: [entry] });
    const result = storeSchema.safeParse({ ...emptyStore(), history: [session] });
    expect(result.success).toBe(true);
    expect(equipmentWithGripLabel(entry.config)).toBe("Poulie");
  });
  it("records a superset as one entry with two sets per completed round", () => {
    let entry = createEntry(
      { ...defaultConfig("leg-curl"), sets: 2, loadKg: 30, reps: 10 },
      { ...defaultConfig("leg-extension"), sets: 2, loadKg: 25, reps: 12 },
    );
    entry = completeSet(entry, "2026-09-07T10:00:00.000Z");
    expect(entry.completedRounds).toBe(1);
    expect(entry.completedSets.map((set) => [set.exerciseId, set.loadKg])).toEqual([
      ["leg-curl", 30],
      ["leg-extension", 25],
    ]);
    entry = completeSet(entry, "2026-09-07T10:03:00.000Z");
    expect(entry.completedRounds).toBe(2);
    expect(entry.completedSets).toHaveLength(4);
    expect(entry.finished).toBe(true);
  });
  it("keeps pyramid load and repetition changes on each completed set", () => {
    let entry = createEntry({
      ...defaultConfig("bench-press"),
      sets: 4,
      loadKg: 50,
      reps: 12,
    });
    entry = completeSet(entry, "2026-09-07T10:00:00.000Z");
    entry = {
      ...entry,
      pyramid: true,
      config: { ...entry.config, loadKg: 55, reps: 10 },
    };
    entry = completeSet(entry, "2026-09-07T10:03:00.000Z");
    expect(entry.completedSets.map((set) => [set.loadKg, set.reps])).toEqual([
      [50, 12],
      [55, 10],
    ]);
    expect(entry.completedRounds).toBe(2);
  });
  it("finishes a partial session with only performed work and leaves the source untouched", () => {
    const session = createSession("push", [
      defaultConfig("bench-press"),
      defaultConfig("incline-press"),
    ]);
    session.exercises[0] = completeSet(session.exercises[0]!);
    const finished = finishSession(session);
    expect(finished.exercises).toHaveLength(1);
    expect(finished.exercises[0]!.completedSets).toHaveLength(1);
    expect(finished.endedAt).not.toBeNull();
    expect(session.endedAt).toBeNull();
    expect(session.exercises).toHaveLength(2);
  });
  it("returns the latest performed configuration and ignores unperformed exercises", () => {
    const older = createSession("push", []);
    older.startedAt = "2026-09-01T10:00:00.000Z";
    const olderEntry = createEntry({
      ...defaultConfig("bench-press"),
      loadKg: 50,
      reps: 10,
    });
    older.exercises = [completeSet(olderEntry, "2026-09-01T10:05:00.000Z")];
    const olderFinished = { ...finishSession(older), endedAt: "2026-09-01T10:10:00.000Z" };

    const latest = createSession("push", []);
    latest.startedAt = "2026-09-08T10:00:00.000Z";
    const latestEntry = createEntry({
      ...defaultConfig("bench-press"),
      loadKg: 60,
      reps: 12,
    });
    latest.exercises = [completeSet(latestEntry, "2026-09-08T10:05:00.000Z")];
    const latestFinished = { ...finishSession(latest), endedAt: "2026-09-08T10:10:00.000Z" };

    expect(lastConfigForExercise([olderFinished, latestFinished], "bench-press")).toMatchObject({
      equipment: "barbell",
      sets: 3,
      loadKg: 60,
      reps: 12,
    });
    const unperformed = createSession("push", [defaultConfig("bench-press")]);
    expect(lastConfigForExercise([unperformed], "bench-press")).toBeNull();
  });
  it("reduces the next repetition target after a neutral exercise rating", () => {
    const session = createSession("push", []);
    session.startedAt = "2026-09-08T10:00:00.000Z";
    const entry = createEntry({ ...defaultConfig("bench-press"), loadKg: 60, reps: 10 });
    session.exercises = [
      {
        ...completeSet(entry, "2026-09-08T10:05:00.000Z"),
        feedback: { mood: "okay", comment: "" },
      },
    ];
    const finished = { ...finishSession(session), endedAt: "2026-09-08T10:10:00.000Z" };

    expect(lastConfigForExercise([finished], "bench-press")).toMatchObject({
      loadKg: 60,
      reps: 9,
    });
  });
  it("progresses a good rating by reps, then load based on the movement type", () => {
    expect(nextConfigForFeedback({ ...defaultConfig("bench-press"), loadKg: 60, reps: 9 }, "good")).toMatchObject({
      loadKg: 60,
      reps: 10,
    });
    expect(nextConfigForFeedback({ ...defaultConfig("bench-press"), loadKg: 60, reps: 10 }, "good")).toMatchObject({
      loadKg: 65,
      reps: 6,
    });
    expect(nextConfigForFeedback({ ...defaultConfig("curl"), loadKg: 12.5, reps: 10 }, "good")).toMatchObject({
      loadKg: 15,
      reps: 6,
    });
  });
  it("regresses a bad rating by reps, then load at the six-rep floor", () => {
    expect(nextConfigForFeedback({ ...defaultConfig("bench-press"), loadKg: 60, reps: 8 }, "bad")).toMatchObject({
      loadKg: 60,
      reps: 7,
    });
    expect(nextConfigForFeedback({ ...defaultConfig("bench-press"), loadKg: 60, reps: 6 }, "bad")).toMatchObject({
      loadKg: 55,
      reps: 10,
    });
    expect(nextConfigForFeedback({ ...defaultConfig("curl"), loadKg: 0, reps: 6 }, "bad")).toMatchObject({
      loadKg: 0,
      reps: 10,
    });
  });
  it("keeps a valid one-repetition target after a neutral exercise rating", () => {
    const session = createSession("push", []);
    const entry = createEntry({ ...defaultConfig("bench-press"), reps: 1 });
    session.exercises = [
      {
        ...completeSet(entry, "2026-09-08T10:05:00.000Z"),
        feedback: { mood: "okay", comment: "" },
      },
    ];

    expect(lastConfigForExercise([finishSession(session)], "bench-press")?.reps).toBe(1);
  });
  it("provides useful defaults for a new free-session exercise", () => {
    expect(defaultFreeConfig("bench-press")).toMatchObject({
      sets: 3,
      restSeconds: 120,
      loadKg: 0,
      reps: 10,
    });
    expect(defaultFreeConfig("row").restSeconds).toBe(120);
    expect(defaultFreeConfig("chest-fly")).toMatchObject({
      sets: 3,
      restSeconds: 90,
      loadKg: 0,
      reps: 10,
    });
    expect(defaultFreeConfig("curl").restSeconds).toBe(90);
  });
  it("roundtrips the active session, history and separate configurations without timers", () => {
    const a = defaultConfig("bench-press"),
      b = { ...a, loadKg: 60 };
    expect(configKey(a)).not.toBe(configKey(b));
    const store = { ...emptyStore(), active: createSession("push", [a]), favorites: [a, b] };
    expect(saveStore(store)).toBe(true);
    expect(loadStore()).toEqual({ store, error: "" });
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain("deadline");
    expect(storeSchema.safeParse(store).success).toBe(true);
  });
  it("preserves invalid data and reports read/write failures", () => {
    localStorage.setItem(STORAGE_KEY, "{bad");
    expect(loadStore().error).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBe("{bad");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(saveStore(emptyStore())).toBe(false);
  });
  it("gives the carnet priority over the restore copy when the browser quota is full", () => {
    const store = { ...emptyStore(), active: createSession("pull", [defaultConfig("row")]) };
    const quota = JSON.stringify(store).length + STORAGE_KEY.length + 10;
    localStorage.setItem(RESTORE_BACKUP_KEY, "x".repeat(quota));
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      let used = key.length + value.length;
      for (let i = 0; i < this.length; i++) {
        const other = this.key(i)!;
        if (other !== key) used += other.length + this.getItem(other)!.length;
      }
      if (used > quota) throw new DOMException("full", "QuotaExceededError");
      setItem.call(this, key, value);
    });
    expect(saveStore(store)).toBe(true);
    expect(loadStore().store).toEqual(store);
    expect(localStorage.getItem(RESTORE_BACKUP_KEY)).toBeNull();
  });
  it("rejects unknown exercise IDs, unsupported equipment and invalid numeric values", () => {
    for (const patch of [
      { exerciseId: "unknown" },
      { equipment: "bodyweight" },
      { sets: 0 },
      { loadKg: -1 },
      { restSeconds: 0 },
    ]) {
      expect(
        storeSchema.safeParse({
          ...emptyStore(),
          favorites: [{ ...defaultConfig("bench-press"), ...patch }],
        }).success,
      ).toBe(false);
    }
  });
  it("replaying a template resets dates, identities and progress without mutating it", () => {
    const config = defaultConfig("bench-press");
    const first = createSession("push", [config]);
    first.exercises[0] = completeSet(first.exercises[0]!);
    const next = createSession(
      "push",
      first.exercises.map((e) => e.config),
    );
    expect(next.id).not.toBe(first.id);
    expect(next.exercises[0]!.id).not.toBe(first.exercises[0]!.id);
    expect(next.exercises[0]!.completedSets).toEqual([]);
    expect(first.exercises[0]!.completedSets).toHaveLength(1);
  });
});
describe("exercise discovery", () => {
  it("finds common exercises without accents, by aliases, region and equipment", () => {
    expect(searchExercises("push", "developpe couche").map((e) => e.id)).toEqual(["bench-press"]);
    expect(searchExercises("push", "bench")[0]!.id).toBe("bench-press");
    expect(
      searchExercises("push", "", "chest", "Pectoraux · haut", "barbell").map((e) => e.id),
    ).toEqual(["incline-press"]);
    expect(searchExercises("pull", "developpe couche")).toEqual([]);
    expect(searchExercises("upper", "squat")).toEqual([]);
    expect(searchExercises("legs", "squat").length).toBeGreaterThan(0);
    expect(searchExercises("pull", "", "shoulders").some((e) => e.id === "reverse-fly")).toBe(true);
  });
  it("includes vertical chest press in the relevant session types", () => {
    expect(searchExercises("push", "vertical chest press").map((e) => e.id)).toEqual([
      "vertical-chest-press",
    ]);
    expect(searchExercises("upper", "chest press").map((e) => e.id)).toContain(
      "vertical-chest-press",
    );
    expect(searchExercises("full", "chest press").map((e) => e.id)).toContain(
      "vertical-chest-press",
    );
  });
  it("finds the outward hip-abduction extension exercise", () => {
    expect(searchExercises("legs", "abducteurs extension").map((exercise) => exercise.id)).toContain(
      "hip-abduction-extension",
    );
  });
  it("finds the unilateral overhead triceps extension by its movement aliases", () => {
    const exercise = exercises.find((item) => item.id === "overhead-triceps-extension");
    expect(exercise).toMatchObject({
      name: "Extension triceps overhead",
      primary: "triceps",
      secondary: [],
      equipment: ["dumbbell"],
      pattern: "push",
    });
    expect(searchExercises("push", "extension derriere la nuque").map((e) => e.id)).toEqual([
      "overhead-triceps-extension",
    ]);
  });
  it("has unique stable IDs and valid defaults for every exercise", () => {
    expect(new Set(exercises.map((e) => e.id)).size).toBe(exercises.length);
    for (const exercise of exercises)
      expect(
        storeSchema.safeParse({ ...emptyStore(), favorites: [defaultConfig(exercise.id)] }).success,
      ).toBe(true);
  });
});

describe("recommended workouts", () => {
  it("covers every format and duration with the right editable workout options", () => {
    expect(recommendedWorkouts).toHaveLength(21);
    for (const kind of ["full", "half", "ppl"] as const) {
      for (const duration of Object.keys(workoutDurations) as Array<
        keyof typeof workoutDurations
      >) {
        expect(recommendedWorkoutsFor(kind, duration)).toHaveLength(kind === "ppl" ? 3 : 2);
      }
    }
  });
  it("builds valid independent configurations for every recommended workout", () => {
    for (const workout of recommendedWorkouts) {
      const configs = configsForRecommendedWorkout(workout);
      expect(configs).toHaveLength(workout.exercises.length);
      expect(storeSchema.safeParse({ ...emptyStore(), favorites: configs }).success).toBe(true);
      expect(configs.every((config) => config.loadKg === 0)).toBe(true);
    }
  });
});
