"use client";

import { useRouter } from "next/navigation";
import { SessionReactions, SportSocial } from "./cloud/social";
import { useSportCloud } from "./cloud/provider";
import { getCloud, friendlyError } from "./cloud/client";
import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import { SportIcon } from "@/components/sport-icon";
import { useThemeMode } from "@/lib/use-theme-mode";
import { ExerciseIcon } from "./exercise-icon";
import { HistoryEditor } from "./history-editor";
import { importPhoto, MAX_SESSION_PHOTOS } from "./photo-utils";
import { preparePhotoStorage } from "./carnet-photos";
import { SportPhoto } from "./sport-photo";
import { StatsDashboard } from "./stats-dashboard";
import { SportView } from "./sport-view";
import { SportAssistant } from "./ai/assistant";
import { CoachAvatar } from "./ai/coach-avatar";
import type { AssistantMode } from "../../supabase/functions/_shared/sport-ai-contract";
import { formatVolume, getSessionVolume } from "./stats";
import { getExerciseProgression, getGlobalProgression } from "./progression";
import { ProgressionBadge } from "./progression-badge";
import {
  configsForRecommendedWorkout,
  recommendedWorkoutsFor,
  workoutDurations,
  type WorkoutDuration,
} from "./recommended-workouts";
import {
  equipmentLabels,
  exercises,
  gripIds,
  gripLabels,
  muscleLabels,
  searchExercises,
  sessionLabels,
  type Equipment,
  type Grip,
  type SessionKind,
} from "./catalog";
import {
  adaptLoadForEquipmentChange,
  completeSet,
  completedRoundCount,
  configKey,
  createEntry,
  createSession,
  defaultConfig,
  defaultFreeConfig,
  equipmentWithGripLabel,
  finishSession,
  lastConfigForExercise,
  loadStore,
  saveStore,
  storeSchema,
  timeLabel,
  type SessionTemplateExercise,
  setExerciseId,
  type ExerciseConfig,
  type ExerciseEntry,
  type ExerciseFeedback,
  type Session,
  type SportStore,
} from "./model";
import { useRestTimer } from "./use-rest-timer";
import styles from "./sport.module.css";

type HistoryItem = {
  session: Session;
  ownerId: string;
  username: string;
  isFriend: boolean;
};

type HistoryFilter = "all" | "mine" | "friends";
type SportTab = "home" | "training" | "history" | "stats" | "favorites" | "social";
type CustomSessionKind = Extract<
  SessionKind,
  "full" | "upper" | "lower" | "push" | "pull" | "legs"
>;

const sportTabs: Exclude<SportTab, "home">[] = [
  "training",
  "history",
  "stats",
  "favorites",
  "social",
];

function tabFromLocation(): SportTab {
  if (typeof window === "undefined") return "home";
  const section = new URLSearchParams(window.location.search).get("section");
  if (section && sportTabs.includes(section as Exclude<SportTab, "home">)) {
    return section as Exclude<SportTab, "home">;
  }
  if (new URLSearchParams(window.location.search).get("social") === "1") return "social";
  return "home";
}

function sportTabUrl(tab: SportTab) {
  const url = new URL(window.location.href);
  url.searchParams.delete("social");
  if (tab === "home") url.searchParams.delete("section");
  else url.searchParams.set("section", tab);
  return `${url.pathname}${url.search}${url.hash}`;
}

const dateLabel = (date: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(
    new Date(date),
  );
const dateTimeLabel = (date: string) =>
  `${dateLabel(date)}, ${new Intl.DateTimeFormat("fr-FR", {
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(date))
    .replace(":", "h")}`;
const exerciseName = (id: string) => exercises.find((ex) => ex.id === id)!.name;
const loadLabel = (c: ExerciseConfig) =>
  c.equipment === "bodyweight"
    ? c.loadKg
      ? `+${c.loadKg} kg de lest`
      : "Poids du corps"
    : `${c.loadKg} kg${c.equipment === "dumbbell" ? " / haltère" : ""}`;
const loadInputLabel = (equipment: Equipment) =>
  equipment === "bodyweight"
    ? "Lest (kg)"
    : equipment === "dumbbell"
      ? "Kg par haltère"
      : "Charge (kg)";
const DEFAULT_RECOVERY_SECONDS = 120;
const recoveryDurations = [30, 60, 90, 120, 180, 300] as const;

function ConfigSummary({ config }: { config: ExerciseConfig }) {
  return (
    <span>
      {equipmentWithGripLabel(config)} · {loadLabel(config)}
      <br />
      {config.sets} séries{config.reps ? ` × ${config.reps} rép.` : ""} · repos{" "}
      {timeLabel(config.restSeconds)}
    </span>
  );
}
function Star({
  selected,
  onClick,
  label,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`${styles.star} ${selected ? styles.starred : ""}`}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
    >
      <svg
        width="23"
        height="23"
        viewBox="0 0 24 24"
        fill={selected ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.7"
        aria-hidden="true"
      >
        <path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2L3 9.6l6.2-.9Z" />
      </svg>
    </button>
  );
}

const feedbackOptions: ReadonlyArray<{
  mood: ExerciseFeedback["mood"];
  label: string;
}> = [
  { mood: "good", label: "Content" },
  { mood: "okay", label: "Moyen" },
  { mood: "bad", label: "Pas content" },
];
function FeedbackFace({ mood }: { mood: ExerciseFeedback["mood"] }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width="32"
      height="32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="13" />
      <path d="M11 12h.01M21 12h.01" strokeWidth="3" />
      <path
        d={mood === "good" ? "M10 19q6 8 12 0" : mood === "bad" ? "M10 23q6-8 12 0" : "M11 21h10"}
      />
    </svg>
  );
}
const feedbackColorClass = (mood: ExerciseFeedback["mood"]) =>
  mood === "good"
    ? styles.feedbackGood
    : mood === "okay"
      ? styles.feedbackOkay
      : styles.feedbackBad;

type FeedbackFormValue = ExerciseFeedback & { photos?: string[] };

function FeedbackForm({
  eyebrow,
  title,
  commentPlaceholder,
  allowPhotos = false,
  nextLabel,
  onSubmit,
}: {
  eyebrow: string;
  title: string;
  commentPlaceholder: string;
  allowPhotos?: boolean;
  nextLabel: string;
  onSubmit: (feedback: FeedbackFormValue) => void;
}) {
  const [mood, setMood] = useState<ExerciseFeedback["mood"] | null>(null);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);

  async function handlePhotoFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    const available = MAX_SESSION_PHOTOS - photos.length;
    if (available <= 0) {
      setPhotoError(`Vous pouvez ajouter au maximum ${MAX_SESSION_PHOTOS} photos.`);
      return;
    }
    const selected = files.slice(0, available);
    setPhotoError(
      files.length > available
        ? `Seules ${MAX_SESSION_PHOTOS} photos peuvent être ajoutées à une séance.`
        : "",
    );
    setPhotoBusy(true);
    try {
      const imported = await Promise.all(selected.map(importPhoto));
      setPhotos((current) => [...current, ...imported].slice(0, MAX_SESSION_PHOTOS));
    } catch {
      setPhotoError("Impossible de charger une photo. Essayez une autre image.");
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <section className={`${styles.panel} ${styles.feedbackPanel}`} aria-labelledby="feedback-title">
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h2 id="feedback-title">{title}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!mood) return;
          onSubmit({ mood, comment: comment.trim(), ...(allowPhotos ? { photos } : {}) });
        }}
      >
        <fieldset className={styles.feedbackChoices}>
          <legend className={styles.visuallyHidden}>Votre ressenti</legend>
          <div className={styles.feedbackOptions}>
            {feedbackOptions.map((option) => (
              <button
                key={option.mood}
                type="button"
                className={`${styles.feedbackOption} ${feedbackColorClass(option.mood)}`}
                aria-pressed={mood === option.mood}
                onClick={() => setMood(option.mood)}
              >
                <span className={styles.feedbackEmoji} aria-hidden="true">
                  <FeedbackFace mood={option.mood} />
                </span>
                <span>{option.label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <label className={`${styles.field} ${styles.feedbackComment}`}>
          <span>
            Commentaire <span className={styles.feedbackOptional}>(facultatif)</span>
          </span>
          <textarea
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength={1000}
            rows={4}
            placeholder={commentPlaceholder}
          />
        </label>
        {allowPhotos && (
          <div className={styles.photoSection}>
            <span className={styles.photoLabel}>
              Photos <span className={styles.feedbackOptional}>(facultatif)</span>
            </span>
            <label className={styles.photoPicker}>
              <input
                className={styles.visuallyHidden}
                type="file"
                accept="image/*"
                multiple
                disabled={photoBusy || photos.length >= MAX_SESSION_PHOTOS}
                onChange={(event) => void handlePhotoFiles(event)}
              />
              <span aria-hidden="true">＋</span>
              {photoBusy ? "Chargement…" : "Ajouter une ou des photos"}
            </label>
            <span className={styles.photoCount}>
              {photos.length}/{MAX_SESSION_PHOTOS} photo{photos.length > 1 ? "s" : ""}
            </span>
            {photoError && (
              <span className={styles.photoError} role="alert">
                {photoError}
              </span>
            )}
            {photos.length > 0 && (
              <div className={styles.photoPreviewList}>
                {photos.map((photo, index) => (
                  <div className={styles.photoPreview} key={photo}>
                    <SportPhoto src={photo} alt={`Photo ${index + 1} ajoutée`} />
                    <button
                      type="button"
                      className={styles.photoRemove}
                      onClick={() => setPhotos((current) => current.filter((_, i) => i !== index))}
                    >
                      Retirer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <button className={styles.primary} type="submit" disabled={!mood || photoBusy}>
          {nextLabel}
        </button>
      </form>
    </section>
  );
}

function RecoveryTimer({
  durationSeconds,
  remaining,
  onDurationChange,
}: {
  durationSeconds: number;
  remaining: number | null;
  onDurationChange: (seconds: number) => void;
}) {
  const running = remaining !== null && remaining > 0;
  const displayedSeconds = remaining ?? durationSeconds;

  return (
    <aside className={styles.recoveryTimer} aria-label="Récupération entre les exercices">
      <div className={styles.recoveryTimerMain}>
        <span className={styles.recoveryTimerLabel}>Récupération</span>
        <strong
          className={styles.recoveryClock}
          role="timer"
          aria-live={running ? "polite" : "off"}
        >
          {timeLabel(displayedSeconds ?? 0)}
        </strong>
      </div>
      <details className={styles.recoverySettings}>
        <summary>Durée</summary>
        <label>
          <span className={styles.visuallyHidden}>Durée de récupération</span>
          <select
            aria-label="Durée de récupération"
            value={durationSeconds}
            onChange={(event) => onDurationChange(Number(event.target.value))}
          >
            {recoveryDurations.map((seconds) => (
              <option key={seconds} value={seconds}>
                {timeLabel(seconds)}
              </option>
            ))}
          </select>
        </label>
      </details>
    </aside>
  );
}

function ConfigForm({
  initial,
  minimumSets = 1,
  onSubmit,
  onCancel,
  onAddSuperset,
  heading,
}: {
  initial: ExerciseConfig;
  minimumSets?: number;
  onSubmit: (config: ExerciseConfig) => void;
  onCancel: () => void;
  onAddSuperset?: (config: ExerciseConfig) => void;
  heading?: string;
}) {
  const [equipment, setEquipment] = useState<Equipment>(initial.equipment);
  const [grip, setGrip] = useState<Grip | "">(initial.grip ?? "");
  const [loadKg, setLoadKg] = useState(initial.loadKg);
  const [formError, setFormError] = useState("");
  const exercise = exercises.find((ex) => ex.id === initial.exerciseId)!;
  return (
    <section className={styles.panel} aria-label="Configuration de l’exercice">
      <p className={styles.eyebrow}>{exercise.region}</p>
      <h2>{heading ?? exercise.name}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          if (!form.reportValidity()) return;
          const values = new FormData(form);
          const restSeconds =
            Number(values.get("restMinutes")) * 60 + Number(values.get("restSeconds"));
          if (restSeconds < 5 || restSeconds > 1800) {
            setFormError("Choisissez un repos entre 0:05 et 30:00.");
            return;
          }
          onSubmit({
            exerciseId: initial.exerciseId,
            equipment,
            ...(equipment === "cable" && grip ? { grip } : {}),
            sets: Number(values.get("sets")),
            restSeconds,
            loadKg,
            reps: values.get("reps") ? Number(values.get("reps")) : null,
          });
        }}
      >
        <label className={styles.field}>
          Matériel
          <select
            value={equipment}
            onChange={(event) => {
              const nextEquipment = event.target.value as Equipment;
              setLoadKg(adaptLoadForEquipmentChange(loadKg, equipment, nextEquipment));
              setEquipment(nextEquipment);
            }}
          >
            {exercise.equipment.map((item) => (
              <option key={item} value={item}>
                {equipmentLabels[item]}
              </option>
            ))}
          </select>
        </label>
        {equipment === "cable" && (
          <label className={styles.field}>
            Prise <span className={styles.optional}>facultatif</span>
            <select value={grip} onChange={(event) => setGrip(event.target.value as Grip | "")}>
              <option value="">Non précisée</option>
              {gripIds.map((item) => (
                <option key={item} value={item}>
                  {gripLabels[item]}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className={styles.fields}>
          <label className={styles.field}>
            Séries
            <input
              autoFocus
              name="sets"
              type="number"
              inputMode="numeric"
              min={minimumSets}
              max={30}
              step={1}
              defaultValue={initial.sets}
              required
            />
          </label>
          <div className={styles.field}>
            Repos (minutes)
            <div className={styles.restInputs}>
              <select
                aria-label="Minutes de repos"
                name="restMinutes"
                defaultValue={Math.min(5, Math.floor(initial.restSeconds / 60))}
                required
              >
                <option value="" disabled>
                  —
                </option>
                {[0, 1, 2, 3, 4, 5].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <span aria-hidden="true">:</span>
              <select
                aria-label="Secondes de repos"
                name="restSeconds"
                defaultValue={(Math.round((initial.restSeconds % 60) / 5) * 5) % 60}
                required
              >
                <option value="" disabled>
                  —
                </option>
                {Array.from({ length: 12 }, (_, i) => i * 5).map((s) => (
                  <option key={s} value={s}>
                    {String(s).padStart(2, "0")}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className={styles.field}>
            {loadInputLabel(equipment)}
            <input
              name="load"
              type="number"
              inputMode="decimal"
              min={0}
              max={2000}
              step={0.25}
              value={loadKg}
              onChange={(event) => {
                const nextLoad = Number(event.target.value);
                if (Number.isFinite(nextLoad) && nextLoad >= 0 && nextLoad <= 2000)
                  setLoadKg(nextLoad);
              }}
              required
            />
          </label>
          <label className={styles.field}>
            Répétitions <span className={styles.optional}>facultatif</span>
            <input
              name="reps"
              type="number"
              inputMode="numeric"
              min={1}
              max={200}
              step={1}
              placeholder="—"
              defaultValue={initial.reps ?? ""}
            />
          </label>
        </div>
        <p className={styles.hint}>
          {equipment === "barbell"
            ? "Charge barre comprise."
            : equipment === "bodyweight"
              ? "0 kg = sans lest ajouté."
              : equipment === "dumbbell"
                ? "Indiquez le poids d’un seul haltère."
                : "Indiquez la charge affichée sur la machine ou la poulie."}
        </p>
        {heading && (
          <p className={styles.hint}>
            Le nombre de séries et le repos seront partagés avec le premier exercice.
          </p>
        )}
        {formError && (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        )}
        <div className={`${styles.actions} ${styles.configActions}`}>
          <button className={styles.primary} type="submit">
            {minimumSets > 1 ? "Appliquer aux prochaines séries" : "Valider l’exercice"}
          </button>
          <button className={styles.secondary} type="button" onClick={onCancel}>
            Annuler
          </button>
          {onAddSuperset && (
            <button
              className={styles.secondary}
              type="button"
              onClick={(event) => {
                const form = event.currentTarget.form;
                if (!form?.reportValidity()) return;
                const values = new FormData(form);
                const restSeconds =
                  Number(values.get("restMinutes")) * 60 + Number(values.get("restSeconds"));
                if (restSeconds < 5 || restSeconds > 1800) {
                  setFormError("Choisissez un repos entre 0:05 et 30:00.");
                  return;
                }
                onAddSuperset({
                  exerciseId: initial.exerciseId,
                  equipment,
                  ...(equipment === "cable" && grip ? { grip } : {}),
                  sets: Number(values.get("sets")),
                  restSeconds,
                  loadKg,
                  reps: values.get("reps") ? Number(values.get("reps")) : null,
                });
              }}
            >
              Ajouter un superset
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function Catalog({
  kind,
  favorites,
  history,
  freeSession,
  lastConfigFor,
  recoveryTimerVisible,
  recoveryDuration,
  recoveryRemaining,
  onRecoveryDurationChange,
  onChoose,
}: {
  kind: SessionKind;
  favorites: ExerciseConfig[];
  history: Session[];
  freeSession: boolean;
  lastConfigFor: (exerciseId: string) => ExerciseConfig | null;
  recoveryTimerVisible: boolean;
  recoveryDuration: number;
  recoveryRemaining: number | null;
  onRecoveryDurationChange: (seconds: number) => void;
  onChoose: (c: ExerciseConfig) => void;
}) {
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState("");
  const [region, setRegion] = useState("");
  const [equipment, setEquipment] = useState("");
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [sessionFilter, setSessionFilter] = useState<SessionKind>(kind);
  const filterOptions =
    kind === "half"
      ? (["half", "upper", "lower"] as const)
      : kind === "ppl"
        ? (["ppl", "push", "pull", "legs"] as const)
        : kind === "upper" || kind === "lower"
          ? (["full", "upper", "lower"] as const)
          : kind === "push" || kind === "pull" || kind === "legs"
            ? (["full", "push", "pull", "legs"] as const)
            : null;
  const base = searchExercises(sessionFilter);
  const availableMuscles = Object.entries(muscleLabels).filter(([id]) =>
    base.some((ex) => ex.primary === id || ex.secondary.some((m) => m === id)),
  );
  const regions = [...new Set(base.filter((ex) => ex.primary === muscle).map((ex) => ex.region))];
  const results = searchExercises(sessionFilter, query, muscle, region, equipment);
  const exerciseProgressions = new Map(
    results.map((exercise) => [exercise.id, getExerciseProgression(history, exercise.id)]),
  );
  const matchingFavorites = favorites.filter(
    (c) =>
      results.some((ex) => ex.id === c.exerciseId) && (!equipment || equipment === c.equipment),
  );
  return (
    <section className={styles.catalog} aria-labelledby="exercise-list-title">
      <div className={`${styles.sectionHeading} ${styles.catalogHeading}`}>
        <div>
          <h2 id="exercise-list-title">Prochain exercice</h2>
        </div>
        {recoveryTimerVisible && (
          <RecoveryTimer
            durationSeconds={recoveryDuration}
            remaining={recoveryRemaining}
            onDurationChange={onRecoveryDurationChange}
          />
        )}
      </div>
      {filterOptions && (
        <div className={styles.segment} aria-label="Filtrer les exercices par séance">
          {filterOptions.map((id) => (
            <button
              key={id}
              aria-pressed={sessionFilter === id}
              onClick={() => {
                setSessionFilter(id as SessionKind);
                setMuscle("");
                setRegion("");
              }}
            >
              {id === "full" || ((kind === "half" || kind === "ppl") && id === kind)
                ? "Tout"
                : sessionLabels[id]}
            </button>
          ))}
        </div>
      )}
      <label className={styles.search}>
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          stroke="currentColor"
          fill="none"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <circle cx="10" cy="10" r="6" />
          <path d="m15 15 6 6" />
        </svg>
        <input
          type="search"
          aria-label="Rechercher un exercice"
          placeholder="Développé couché, squat…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className={styles.filters}>
        <label className={styles.field}>
          Muscle
          <select
            aria-label="Muscle"
            value={muscle}
            onChange={(e) => {
              setMuscle(e.target.value);
              setRegion("");
            }}
          >
            <option value="">Tous les muscles</option>
            {availableMuscles.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Matériel
          <select
            aria-label="Matériel"
            value={equipment}
            onChange={(e) => setEquipment(e.target.value)}
          >
            <option value="">Tout le matériel</option>
            {Object.entries(equipmentLabels).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {regions.length > 1 && (
        <label className={styles.field}>
          Zone principale
          <select value={region} onChange={(e) => setRegion(e.target.value)}>
            <option value="">Toutes les zones</option>
            {regions.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      )}
      <div className={styles.listMeta}>
        <span>{onlyFavorites ? matchingFavorites.length : results.length} résultat(s)</span>
        <button
          type="button"
          aria-pressed={onlyFavorites}
          onClick={() => setOnlyFavorites(!onlyFavorites)}
        >
          {onlyFavorites ? "Tous les exercices" : "Mes favoris"}
        </button>
      </div>
      <div className={onlyFavorites ? styles.exerciseList : styles.exerciseGrid}>
        {onlyFavorites
          ? matchingFavorites.map((c) => (
              <button key={configKey(c)} className={styles.exerciseRow} onClick={() => onChoose(c)}>
                <span>
                  <strong>{exerciseName(c.exerciseId)}</strong>
                  <ConfigSummary config={c} />
                </span>
                <span aria-hidden="true">＋</span>
              </button>
            ))
          : results.map((ex) => (
              <button
                key={ex.id}
                className={styles.exerciseTile}
                aria-label={ex.name}
                onClick={() => {
                  const previous = lastConfigFor(ex.id);
                  const nextEquipment = equipment ? (equipment as Equipment) : previous?.equipment;
                  onChoose({
                    ...(previous ??
                      (freeSession ? defaultFreeConfig(ex.id) : defaultConfig(ex.id))),
                    ...(nextEquipment
                      ? {
                          equipment: nextEquipment,
                          ...(previous
                            ? {
                                loadKg: adaptLoadForEquipmentChange(
                                  previous.loadKg,
                                  previous.equipment,
                                  nextEquipment,
                                ),
                              }
                            : {}),
                        }
                      : {}),
                  });
                }}
              >
                <ExerciseIcon exercise={ex} />
                <strong>{ex.name}</strong>
                {exerciseProgressions.get(ex.id)!.practiceCount > 0 && (
                  <ProgressionBadge
                    kind="exercise"
                    level={exerciseProgressions.get(ex.id)!.level}
                    compact
                  />
                )}
              </button>
            ))}
      </div>
      {(onlyFavorites ? !matchingFavorites.length : !results.length) && (
        <div className={styles.empty}>
          <h3>Aucun exercice ici</h3>
          <p>
            {onlyFavorites
              ? "Ajoutez une configuration avec l’étoile pendant votre séance, ou élargissez les filtres."
              : "Essayez un autre nom ou élargissez les filtres."}
          </p>
          <button
            className={styles.secondary}
            onClick={() => {
              setQuery("");
              setMuscle("");
              setRegion("");
              setEquipment("");
              setOnlyFavorites(false);
              setSessionFilter(kind);
            }}
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}
    </section>
  );
}

const homeMenu = [
  ["training", "Séances", "Démarrer ou reprendre une séance"],
  ["history", "Historique", "Vos séances passées, exercice par exercice"],
  ["stats", "Profil", "Votre progression et vos statistiques"],
  ["favorites", "Favoris", "Exercices et séances enregistrés"],
  ["social", "Social", "Vos amis et leurs entraînements"],
] as const;

function relativeSessionAge(date: string) {
  const startOfDay = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.max(
    0,
    Math.floor((startOfDay(new Date()) - startOfDay(new Date(date))) / 86_400_000),
  );
  if (days === 0) return "aujourd’hui";
  if (days === 1) return "hier";
  return `il y a ${days} jours`;
}

function HomeProgressPrompt({ history, active }: { history: Session[]; active: Session | null }) {
  const progression = getGlobalProgression(history);
  const lastSession = [...history]
    .filter((session) => session.endedAt)
    .sort((a, b) => Date.parse(b.endedAt ?? b.startedAt) - Date.parse(a.endedAt ?? a.startedAt))[0];
  let message = "Votre première séance vous attend pour débloquer le statut Explorateur.";
  if (active) {
    message = "Vous avez une séance en cours : reprenez-la pour continuer votre progression.";
  } else if (lastSession && progression.nextStatus) {
    const remaining = progression.nextStatus.threshold - progression.sessions;
    const sessionName = lastSession.name || sessionLabels[lastSession.kind];
    message = `Votre dernière séance ${sessionName} était ${relativeSessionAge(lastSession.endedAt ?? lastSession.startedAt)} · ${formatVolume(getSessionVolume(lastSession))} soulevés · plus que ${remaining} séance${remaining > 1 ? "s" : ""} avant le statut ${progression.nextStatus.label}.`;
  } else if (lastSession) {
    const sessionName = lastSession.name || sessionLabels[lastSession.kind];
    message = `Votre dernière séance ${sessionName} était ${relativeSessionAge(lastSession.endedAt ?? lastSession.startedAt)} · ${formatVolume(getSessionVolume(lastSession))} soulevés · statut ${progression.status.label} atteint.`;
  }
  return (
    <section className={styles.homeProgressPrompt} aria-label="Prochaine étape">
      <ProgressionBadge kind="status" status={progression.status} compact />
      <p>{message}</p>
    </section>
  );
}

function HomeIcon({ id }: { id: (typeof homeMenu)[number][0] }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (id === "training")
    return (
      <svg {...common}>
        <path d="M4 9v6M20 9v6M7 6v12M17 6v12M7 12h10M2 11h2M22 11h-2" />
      </svg>
    );
  if (id === "history")
    return (
      <svg {...common}>
        <path d="M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 8v4l3 2" />
      </svg>
    );
  if (id === "stats")
    return (
      <svg {...common}>
        <path d="M5 21V10M12 21V4M19 21v-7M3 21h18" />
      </svg>
    );
  if (id === "favorites")
    return (
      <svg {...common}>
        <path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2L3 9.6l6.2-.9Z" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 6a3 3 0 0 1 0 6M17 14.5a5.5 5.5 0 0 1 3.5 5.1" />
    </svg>
  );
}

function TrainingArtwork() {
  return (
    <svg className={styles.trainingArtwork} viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <circle cx="100" cy="100" r="84" stroke="currentColor" strokeWidth="0.75" />
      <circle
        cx="100"
        cy="100"
        r="67"
        stroke="currentColor"
        strokeWidth="0.75"
        strokeDasharray="2 8"
      />
      <path d="M100 4v24M100 172v24M4 100h24M172 100h24" stroke="currentColor" />
      <g transform="rotate(-32 100 100)" stroke="currentColor" strokeWidth="3">
        <rect x="40" y="67" width="15" height="66" rx="4" />
        <rect x="55" y="51" width="20" height="98" rx="5" />
        <rect x="125" y="51" width="20" height="98" rx="5" />
        <rect x="145" y="67" width="15" height="66" rx="4" />
        <path d="M75 95h50M75 105h50M30 100h10M160 100h10" />
      </g>
    </svg>
  );
}

export function SportApp() {
  const [store, setStore] = useState<SportStore | null>(null);
  const storeRef = useRef<SportStore | null>(null);
  const [error, setError] = useState("");
  const [readBlocked, setReadBlocked] = useState(false);
  const [tab, setTab] = useState<SportTab>("home");
  const tabRef = useRef<SportTab>("home");
  const [exitConfirmation, setExitConfirmation] = useState(false);
  const router = useRouter();
  const { theme, selectTheme } = useThemeMode("dark");
  const [kind, setKind] = useState<Extract<SessionKind, "full" | "half" | "ppl">>("full");
  const [customKind, setCustomKind] = useState<CustomSessionKind | null>("full");
  const [workoutType, setWorkoutType] = useState<"recommended" | "free">("recommended");
  const [workoutDuration, setWorkoutDuration] = useState<WorkoutDuration>("medium");
  const [editing, setEditing] = useState<{
    config: ExerciseConfig;
    entryId?: string;
    superset?: ExerciseConfig;
  } | null>(null);
  const [supersetDraft, setSupersetDraft] = useState<ExerciseConfig | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [assistant, setAssistant] = useState<{
    mode: AssistantMode;
    focusSessionId?: string;
  } | null>(null);
  const [editHistory, setEditHistory] = useState(false);
  const [deleteHistory, setDeleteHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [feedbackEntryId, setFeedbackEntryId] = useState<string | null>(null);
  const [sessionFeedbackOpen, setSessionFeedbackOpen] = useState(false);
  const [photoViewer, setPhotoViewer] = useState<{ photos: string[]; index: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [recoveryDuration, setRecoveryDuration] = useState(DEFAULT_RECOVERY_SECONDS);
  const [recoveryTimerVisible, setRecoveryTimerVisible] = useState(false);
  const [friendHistory, setFriendHistory] = useState<HistoryItem[]>([]);
  const [friendHistoryLoading, setFriendHistoryLoading] = useState(false);
  const timer = useRestTimer();
  const cloud = useSportCloud();

  function openAssistant(mode: AssistantMode, trigger: HTMLButtonElement, focusSessionId?: string) {
    trigger.focus();
    setAssistant({ mode, focusSessionId });
  }

  function navigateToTab(next: SportTab, replace = false) {
    if (typeof window !== "undefined") {
      const nextState = {
        ...(window.history.state ?? {}),
        antaverseSport: true,
        sportView: next,
      };
      window.history[replace ? "replaceState" : "pushState"](nextState, "", sportTabUrl(next));
    }
    tabRef.current = next;
    setTab(next);
  }

  function resetSectionState() {
    setDetailId(null);
    setEditing(null);
    setSupersetDraft(null);
    setEditHistory(false);
    setDeleteHistory(false);
    setConfirmFinish(false);
    setNotice("");
  }

  useEffect(() => {
    const client = getCloud();
    const id = cloud.session?.user.id;
    if (tab !== "history" || !client || !id || !cloud.profile) {
      return;
    }
    let live = true;
    void (async () => {
      if (live) setFriendHistoryLoading(true);
      try {
        const { data: relations, error: relationsError } = await client
          .from("friendships")
          .select("requester,recipient,accepted_at")
          .or(`requester.eq.${id},recipient.eq.${id}`)
          .not("accepted_at", "is", null);
        if (relationsError) throw relationsError;
        const friendIds = [
          ...new Set(
            ((relations ?? []) as { requester: string; recipient: string }[]).map((friend) =>
              friend.requester === id ? friend.recipient : friend.requester,
            ),
          ),
        ];
        if (!friendIds.length) {
          if (live) setFriendHistory([]);
          return;
        }
        const [{ data: profiles, error: profilesError }, { data: sessions, error: sessionsError }] =
          await Promise.all([
            client.from("profiles").select("id,username").in("id", friendIds),
            client
              .from("sport_sessions")
              .select("user_id,payload")
              .in("user_id", friendIds)
              .order("ended_at", { ascending: false })
              .limit(100),
          ]);
        if (profilesError) throw profilesError;
        if (sessionsError) throw sessionsError;
        const usernames = Object.fromEntries(
          (profiles ?? []).map((profile) => [profile.id, profile.username]),
        );
        const items = (sessions ?? []).flatMap((row) => {
          const parsed = storeSchema.shape.history.element.safeParse(row.payload);
          return parsed.success
            ? [
                {
                  session: parsed.data,
                  ownerId: row.user_id,
                  username: usernames[row.user_id] ?? "joueur",
                  isFriend: true,
                },
              ]
            : [];
        });
        if (live) setFriendHistory(items);
      } catch (error) {
        if (live) {
          setFriendHistory([]);
          setNotice(friendlyError(error));
        }
      } finally {
        if (live) setFriendHistoryLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [cloud.profile, cloud.session, tab]);
  useEffect(() => {
    // Defer hydration so server and initial browser markup agree. Older carnets
    // move their inline photos to IndexedDB before being read.
    let mounted = true;
    void preparePhotoStorage().then(() => {
      if (!mounted) return;
      const initialTab = tabFromLocation();
      const currentState = window.history.state ?? {};
      const homeUrl = sportTabUrl("home");
      const initialUrl = sportTabUrl(initialTab);

      // Keep a real Sport home entry in the browser history. A section opened
      // directly is treated as if it had been reached from that home page.
      window.history.replaceState(
        { ...currentState, antaverseSport: true, sportView: "home", sportHomeBoundary: true },
        "",
        homeUrl,
      );
      window.history.pushState(
        { antaverseSport: true, sportView: "home", sportHomeGuard: true },
        "",
        homeUrl,
      );
      if (initialTab !== "home") {
        window.history.pushState({ antaverseSport: true, sportView: initialTab }, "", initialUrl);
      }
      tabRef.current = initialTab;
      setTab(initialTab);
      const loaded = loadStore();
      storeRef.current = loaded.store;
      setStore(loaded.store);
      setError(loaded.error);
      setReadBlocked(Boolean(loaded.error));
    });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const previousTab = tabRef.current;
      const nextTab = tabFromLocation();
      const isLeavingSportHome =
        previousTab === "home" && nextTab === "home" && Boolean(event.state?.sportHomeBoundary);

      if (isLeavingSportHome) {
        window.history.pushState(
          { antaverseSport: true, sportView: "home", sportHomeGuard: true },
          "",
          sportTabUrl("home"),
        );
        setExitConfirmation(true);
        return;
      }

      tabRef.current = nextTab;
      setTab(nextTab);
      setExitConfirmation(false);
      resetSectionState();
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);
  useEffect(() => {
    if (!photoViewer) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPhotoViewer(null);
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [photoViewer]);
  function update(transform: (current: SportStore) => SportStore) {
    if (!storeRef.current || readBlocked) return;
    const next = transform(storeRef.current);
    const saved = saveStore(next);
    setError(
      saved
        ? ""
        : "Sauvegarde impossible : l’espace que le navigateur réserve à Sport est plein, quel que soit le stockage libre du téléphone. Vos modifications restent en mémoire. Retirez des photos d’anciennes séances puis réessayez avant de fermer cette page.",
    );
    storeRef.current = next;
    setStore(next);
  }
  function updateEntry(id: string, transform: (entry: ExerciseEntry) => ExerciseEntry) {
    update((s) =>
      s.active
        ? {
            ...s,
            active: {
              ...s.active,
              exercises: s.active.exercises.map((e) => (e.id === id ? transform(e) : e)),
            },
          }
        : s,
    );
  }
  function toggleFavorite(config: ExerciseConfig) {
    update((s) => ({
      ...s,
      favorites: s.favorites.some((c) => configKey(c) === configKey(config))
        ? s.favorites.filter((c) => configKey(c) !== configKey(config))
        : [...s.favorites, { ...config }],
    }));
  }
  function selectedCustomSessionKind(): CustomSessionKind {
    if (customKind) return customKind;
    return kind === "half" ? "upper" : kind === "ppl" ? "push" : "full";
  }
  function start(
    kind: SessionKind,
    configs: Array<ExerciseConfig | SessionTemplateExercise> = [],
    name?: string,
    source: "free" | "recommended" = "free",
  ) {
    if (storeRef.current?.active) {
      navigateToTab("training");
      setNotice("Votre séance en cours vous attend. Terminez-la avant d’en commencer une autre.");
      return;
    }
    const session = createSession(kind, [], name, source);
    session.exercises = configs.map((preset) =>
      "config" in preset ? createEntry(preset.config, preset.superset) : createEntry(preset),
    );
    update((s) => ({ ...s, active: session }));
    timer.stop();
    setRecoveryTimerVisible(false);
    setEditing(null);
    setSupersetDraft(null);
    setFeedbackEntryId(null);
    setSessionFeedbackOpen(false);
    navigateToTab("training");
    setNotice("");
    setDetailId(null);
  }
  function toggleTemplate(session: Session) {
    update((s) => ({
      ...s,
      templates: s.templates.some((t) => t.id === session.id)
        ? s.templates.filter((t) => t.id !== session.id)
        : [
            ...s.templates,
            {
              id: session.id,
              name: `${session.name || sessionLabels[session.kind]} · ${dateLabel(session.startedAt)}`,
              kind: session.kind,
              exercises: session.exercises.map((e) => ({
                config: { ...e.config },
                ...(e.superset ? { superset: { ...e.superset } } : {}),
              })),
            },
          ],
    }));
  }
  if (!store)
    return (
      <main className={styles.shell}>
        <p role="status">Ouverture du carnet…</p>
      </main>
    );
  const active = store.active;
  const current = active?.exercises.find((e) => !e.finished);
  const showRecoveryTimer = Boolean(
    active && !current && (recoveryTimerVisible || timer.remaining !== null),
  );
  const feedbackEntry =
    active?.exercises.find((e) => e.id === feedbackEntryId) ??
    active?.exercises.find(
      (e) => e.finished && completedRoundCount(e) === e.config.sets && !e.feedback,
    );
  const allHistoryItems: HistoryItem[] = [
    ...store.history.map((session) => ({
      session,
      ownerId: cloud.session?.user.id ?? "local",
      username: cloud.profile?.username ?? "moi",
      isFriend: false,
    })),
    ...(tab === "history" && cloud.session && cloud.profile ? friendHistory : []),
  ].sort(
    (a, b) => new Date(b.session.startedAt).getTime() - new Date(a.session.startedAt).getTime(),
  );
  const historyItems = allHistoryItems.filter((item) =>
    historyFilter === "all" ? true : historyFilter === "friends" ? item.isFriend : !item.isFriend,
  );
  const detailItem = historyItems.find((item) => item.session.id === detailId);
  const detail = detailItem?.session;
  const detailIsFriend = detailItem?.isFriend ?? false;
  const totalSets = active?.exercises.reduce((sum, e) => sum + e.completedSets.length, 0) ?? 0;
  const exerciseCountLabel = (entry: ExerciseEntry) =>
    entry.superset
      ? `${exerciseName(entry.config.exerciseId)} + ${exerciseName(entry.superset.exerciseId)}`
      : exerciseName(entry.config.exerciseId);
  const isFavorite = (c: ExerciseConfig) =>
    store.favorites.some((f) => configKey(f) === configKey(c));
  function saveActiveSession(feedback?: FeedbackFormValue) {
    if (!active) return;
    const finished = finishSession(feedback ? { ...active, feedback } : active);
    update((s) => ({
      ...s,
      active: null,
      history: finished.exercises.length ? [finished, ...s.history] : s.history,
    }));
    timer.stop();
    setConfirmFinish(false);
    setSessionFeedbackOpen(false);
    setEditing(null);
    setSupersetDraft(null);
    setNotice(
      finished.exercises.length
        ? `Séance enregistrée · ${formatVolume(getSessionVolume(finished))} soulevés.`
        : "Séance vide fermée.",
    );
    if (finished.exercises.length) {
      navigateToTab("history");
      setDetailId(finished.id);
    }
  }

  return (
    <main className={styles.shell} data-theme={theme} data-section={tab}>
      <header className={styles.header}>
        {tab === "home" ? (
          <button
            type="button"
            className={styles.back}
            aria-label="Retour aux jeux AntaVerse"
            onClick={() => setExitConfirmation(true)}
          >
            ← <span>AntaVerse</span>
          </button>
        ) : (
          <button
            type="button"
            className={styles.back}
            onClick={() => {
              navigateToTab("home", true);
              resetSectionState();
            }}
          >
            ← <span>Accueil</span>
          </button>
        )}
        <span className={styles.wordmark}>
          <SportIcon /> SPORT
        </span>
        <button
          className={styles.themeButton}
          aria-label={theme === "dark" ? "Mode clair" : "Mode sombre"}
          onClick={() => selectTheme(theme === "dark" ? "light" : "dark")}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            {theme === "dark" ? (
              <>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
              </>
            ) : (
              <path d="M20.5 13A9 9 0 0 1 11 3.5 9 9 0 1 0 20.5 13Z" />
            )}
          </svg>
        </button>
      </header>
      <nav className={styles.nav} aria-label="Carnet de sport" hidden={tab === "home"}>
        {(
          [
            ["training", "Séance"],
            ["history", "Historique"],
            ["stats", "Profil"],
            ["favorites", "Favoris"],
            ["social", "Social"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              navigateToTab(id);
              if (id === "training" && !active) setWorkoutType("recommended");
              setDetailId(null);
              setEditHistory(false);
              setDeleteHistory(false);
              setConfirmFinish(false);
            }}
          >
            <HomeIcon id={id} />
            {label}
            {id === "training" && active && <span className={styles.dot} aria-label="en cours" />}
          </button>
        ))}
      </nav>
      {error && (
        <div className={styles.error} role="alert">
          <p>{error}</p>
          {!readBlocked && (
            <button className={styles.secondary} onClick={() => update((s) => s)}>
              Réessayer la sauvegarde
            </button>
          )}
        </div>
      )}
      <p className={styles.notice} role="status">
        {notice}
      </p>
      {readBlocked ? (
        <div className={styles.empty}>
          <h1>Carnet indisponible</h1>
          <p>Rechargez la page pour réessayer de lire vos données.</p>
        </div>
      ) : (
        <>
          <SportView
            key={tab}
            screen={`${tab}:${current?.id ?? ""}:${Boolean(editing)}:${feedbackEntry?.id ?? ""}:${detailId ?? ""}:${editHistory}:${confirmFinish}:${sessionFeedbackOpen}`}
          >
            {tab === "home" && (
              <section className={styles.home}>
                <div className={styles.homeHero}>
                  <h1>
                    Carnet de <span>sport</span>
                  </h1>
                </div>
                <HomeProgressPrompt history={store.history} active={store.active} />
                <div className={styles.homeMenu}>
                  {homeMenu.map(([id, label, desc]) => (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.homeButton} ${id === "training" ? styles.homeButtonPrimary : ""}`}
                      onClick={() => {
                        navigateToTab(id);
                        if (id === "training" && !active) setWorkoutType("recommended");
                        setDetailId(null);
                        setEditing(null);
                        setSupersetDraft(null);
                        setEditHistory(false);
                        setDeleteHistory(false);
                        setConfirmFinish(false);
                        setNotice("");
                      }}
                    >
                      <span className={styles.homeButtonIcon}>
                        <HomeIcon id={id} />
                      </span>
                      {id === "training" && <TrainingArtwork />}
                      <span className={styles.homeButtonText}>
                        <strong>
                          {label}
                          {id === "training" && active && (
                            <span className={styles.dot} aria-label="séance en cours" />
                          )}
                          {id !== "training" && (
                            <span className={styles.homeButtonChevron} aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                <path
                                  d="m9 6 6 6-6 6"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </span>
                          )}
                        </strong>
                        <span>{desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            {tab === "training" && !active && (
              <>
                <section className={styles.hero}>
                  <h1>Nouvelle séance</h1>
                  <div className={styles.heroMark} aria-hidden="true">
                    <SportIcon />
                  </div>
                </section>
                <section className={`${styles.panel} ${styles.coachEntry}`} aria-label="Assistant Sport">
                  <div className={styles.actions}>
                    <button
                      className={styles.secondary}
                      type="button"
                      onClick={(event) => openAssistant("prepare", event.currentTarget)}
                    >
                      <CoachAvatar small />
                      <span>Préparer ma séance à l’aide du coach</span>
                    </button>
                  </div>
                </section>
                <section className={styles.panel}>
                  <h2>Format de séance</h2>
                  <div className={styles.segment} aria-label="Format d’entraînement">
                    {(
                      [
                        ["full", "Full body"],
                        ["half", "Half body"],
                        ["ppl", "Push Pull Legs"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        aria-label={label}
                        aria-pressed={kind === id}
                        onClick={() => {
                          setKind(id);
                          setCustomKind(id === "full" ? "full" : null);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <h2>Construction de séance</h2>
                  <div className={styles.segment} aria-label="Type d’entraînement">
                    <button
                      aria-label="Séances recommandées"
                      aria-pressed={workoutType === "recommended"}
                      onClick={() => setWorkoutType("recommended")}
                    >
                      Séances recommandées
                    </button>
                    <button
                      aria-label="Entraînement libre"
                      aria-pressed={workoutType === "free"}
                      onClick={() => setWorkoutType("free")}
                    >
                      Entraînement libre
                    </button>
                  </div>
                  {workoutType === "free" && kind === "half" && (
                    <>
                      <h2>Partie du corps</h2>
                      <div className={styles.segment} aria-label="Partie du corps travaillée">
                        {(["upper", "lower"] as const).map((id) => (
                          <button
                            key={id}
                            aria-pressed={customKind === id}
                            onClick={() => setCustomKind(id)}
                          >
                            {sessionLabels[id]}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {workoutType === "free" && kind === "ppl" && (
                    <>
                      <h2>Partie du corps</h2>
                      <div className={styles.segment} aria-label="Partie du corps travaillée">
                        {(["push", "pull", "legs"] as const).map((id) => (
                          <button
                            key={id}
                            aria-pressed={customKind === id}
                            onClick={() => setCustomKind(id)}
                          >
                            {sessionLabels[id]}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  {workoutType === "recommended" ? (
                    <div className={styles.recommendedSetup}>
                      <h3>Durée disponible</h3>
                      <div className={styles.segment} aria-label="Durée de l’entraînement">
                        {(
                          Object.entries(workoutDurations) as [
                            WorkoutDuration,
                            (typeof workoutDurations)[WorkoutDuration],
                          ][]
                        ).map(([id, duration]) => (
                          <button
                            key={id}
                            aria-pressed={workoutDuration === id}
                            onClick={() => setWorkoutDuration(id)}
                          >
                            {duration.label}
                            <br />
                            <small>{duration.minutes} min</small>
                          </button>
                        ))}
                      </div>
                      <div className={styles.recommendedList}>
                        {recommendedWorkoutsFor(kind, workoutDuration).map((workout) => (
                          <button
                            className={styles.recommendedWorkout}
                            key={workout.id}
                            onClick={() =>
                              start(
                                workout.sessionKind,
                                configsForRecommendedWorkout(workout),
                                workout.name,
                                "recommended",
                              )
                            }
                          >
                            <span>
                              <strong>{workout.name}</strong>
                            </span>
                            <span aria-hidden="true">→</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : workoutType === "free" ? (
                    <button
                      className={styles.primary}
                      disabled={!customKind}
                      onClick={() => {
                        if (customKind) start(customKind);
                      }}
                    >
                      Commencer ma séance <span aria-hidden="true">→</span>
                    </button>
                  ) : null}
                </section>
              </>
            )}
            {tab === "training" && active && (
              <>
                <div className={styles.sessionHeading}>
                  <div>
                    <p className={styles.eyebrow}>
                      Séance en cours · {dateLabel(active.startedAt)}
                    </p>
                    <h1>{active.name || sessionLabels[active.kind]}</h1>
                    {active.name && (
                      <p className={styles.sessionFormat}>{sessionLabels[active.kind]}</p>
                    )}
                  </div>
                  <button
                    className={styles.secondary}
                    aria-label="Terminer ma séance"
                    disabled={Boolean(feedbackEntry) || sessionFeedbackOpen}
                    onClick={() => {
                      timer.stop();
                      setConfirmFinish(true);
                    }}
                  >
                    Terminer la séance
                  </button>
                </div>
                {confirmFinish ? null : feedbackEntry ? (
                  <FeedbackForm
                    eyebrow="Exercice terminé"
                    title={`Comment s’est passé ${feedbackEntry.superset ? "le superset" : exerciseName(feedbackEntry.config.exerciseId)} ?`}
                    commentPlaceholder="Une remarque sur l’exercice ?"
                    nextLabel={
                      active.exercises.some(
                        (entry) => !entry.finished && entry.id !== feedbackEntry.id,
                      )
                        ? "Passer à l’exercice suivant"
                        : "Choisir l’exercice suivant"
                    }
                    onSubmit={(feedback) => {
                      updateEntry(feedbackEntry.id, (entry) => ({ ...entry, feedback }));
                      setFeedbackEntryId(null);
                      setRecoveryTimerVisible(true);
                      timer.start(recoveryDuration);
                      setNotice("Ressenti enregistré. Récupération lancée.");
                    }}
                  />
                ) : editing ? (
                  <ConfigForm
                    key={`${editing.entryId ?? "new"}-${configKey(editing.config)}`}
                    initial={editing.config}
                    minimumSets={
                      editing.entryId
                        ? (active.exercises.find((e) => e.id === editing.entryId)?.completedSets
                            .length ?? 0) + 1
                        : 1
                    }
                    onCancel={() => {
                      setEditing(null);
                      setSupersetDraft(null);
                    }}
                    onSubmit={(config) => {
                      const alignedConfig =
                        editing.superset && !editing.entryId
                          ? {
                              ...config,
                              sets: editing.superset.sets,
                              restSeconds: editing.superset.restSeconds,
                            }
                          : config;
                      if (editing.entryId)
                        updateEntry(editing.entryId, (e) => ({
                          ...e,
                          config: alignedConfig,
                          ...(editing.superset ? { superset: editing.superset } : {}),
                        }));
                      else
                        update((s) =>
                          s.active
                            ? {
                                ...s,
                                active: {
                                  ...s.active,
                                  exercises: [
                                    ...s.active.exercises,
                                    createEntry(
                                      editing.superset ?? alignedConfig,
                                      editing.superset ? alignedConfig : undefined,
                                    ),
                                  ],
                                },
                              }
                            : s,
                        );
                      setEditing(null);
                      setSupersetDraft(null);
                      setNotice("");
                    }}
                    onAddSuperset={
                      active.source !== "recommended" && !editing.entryId && !editing.superset
                        ? (config) => {
                            setSupersetDraft(config);
                            setEditing(null);
                            setNotice("Choisissez le deuxième exercice du superset.");
                          }
                        : undefined
                    }
                    heading={editing.superset ? "Deuxième exercice du superset" : undefined}
                  />
                ) : current ? (
                  <section
                    className={`${styles.workout} ${styles.guidedWorkout}`}
                    aria-label="Exercice en cours"
                  >
                    <header className={styles.workoutHeader}>
                      <div className={styles.workoutIdentity}>
                        <h2>{exerciseCountLabel(current)}</h2>
                        {current.superset && (
                          <p className={styles.sessionFormat}>Superset · 2 exercices</p>
                        )}
                      </div>
                      <div className={styles.workoutTools}>
                        {!current.superset && (
                          <button
                            type="button"
                            className={`${styles.pyramidToggle} ${current.pyramid ? styles.pyramidActive : ""}`}
                            aria-pressed={current.pyramid}
                            onClick={() =>
                              updateEntry(current.id, (entry) => ({
                                ...entry,
                                pyramid: !entry.pyramid,
                              }))
                            }
                          >
                            Pyramidal
                          </button>
                        )}
                        <Star
                          selected={isFavorite(current.config)}
                          label="Configuration favorite"
                          onClick={() => toggleFavorite(current.config)}
                        />
                      </div>
                    </header>
                    <div className={styles.workoutFocus}>
                      <div className={styles.guidedFocusTop}>
                        <div className={styles.quickProgress}>
                          <div
                            className={`${styles.sets} ${styles.quickSets}`}
                            aria-label={`${completedRoundCount(current)} ${current.superset ? "tours sur" : "séries sur"} ${current.config.sets} ${current.superset ? "effectués" : "effectuées"}`}
                          >
                            {Array.from({ length: current.config.sets }, (_, i) => (
                              <span
                                key={i}
                                className={
                                  i < completedRoundCount(current)
                                    ? styles.setDone
                                    : i === completedRoundCount(current)
                                      ? styles.setCurrent
                                      : ""
                                }
                              >
                                {i < completedRoundCount(current) ? "✓" : i + 1}
                              </span>
                            ))}
                          </div>
                        </div>
                        {active.source === "recommended" && (
                          <label className={styles.quickLoad}>
                            <span>{loadInputLabel(current.config.equipment)}</span>
                            <input
                              aria-label={`Charge pour ${exerciseName(current.config.exerciseId)}`}
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={2000}
                              step={0.25}
                              value={current.config.loadKg}
                              onChange={(event) => {
                                const loadKg = Number(event.target.value);
                                if (!Number.isFinite(loadKg) || loadKg < 0 || loadKg > 2000) return;
                                updateEntry(current.id, (entry) => ({
                                  ...entry,
                                  config: { ...entry.config, loadKg },
                                }));
                              }}
                            />
                          </label>
                        )}
                      </div>
                      {current.pyramid && (
                        <div
                          className={styles.pyramidPanel}
                          aria-label="Réglages de la prochaine série"
                        >
                          <p className={styles.eyebrow}>
                            Pyramidal · série {completedRoundCount(current) + 1}
                          </p>
                          <div className={styles.pyramidFields}>
                            <label className={styles.quickLoad}>
                              <span>{loadInputLabel(current.config.equipment)}</span>
                              <input
                                aria-label={`Charge de la série ${completedRoundCount(current) + 1}`}
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={2000}
                                step={0.25}
                                value={current.config.loadKg}
                                onChange={(event) => {
                                  const loadKg = Number(event.target.value);
                                  if (!Number.isFinite(loadKg) || loadKg < 0 || loadKg > 2000)
                                    return;
                                  updateEntry(current.id, (entry) => ({
                                    ...entry,
                                    config: { ...entry.config, loadKg },
                                  }));
                                }}
                              />
                            </label>
                            <label className={styles.quickLoad}>
                              <span>
                                Répétitions <span className={styles.optional}>facultatif</span>
                              </span>
                              <input
                                aria-label={`Répétitions de la série ${completedRoundCount(current) + 1}`}
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={200}
                                step={1}
                                placeholder="—"
                                value={current.config.reps ?? ""}
                                onChange={(event) => {
                                  const reps = event.target.value
                                    ? Number(event.target.value)
                                    : null;
                                  if (
                                    reps !== null &&
                                    (!Number.isInteger(reps) || reps < 1 || reps > 200)
                                  )
                                    return;
                                  updateEntry(current.id, (entry) => ({
                                    ...entry,
                                    config: { ...entry.config, reps },
                                  }));
                                }}
                              />
                            </label>
                          </div>
                          <p className={styles.hint}>
                            Ces valeurs seront enregistrées sur la prochaine série. Ajustez-les
                            avant chaque validation.
                          </p>
                        </div>
                      )}
                      <div className={styles.timerRow}>
                        <div
                          className={styles.timer}
                          style={
                            {
                              "--rest-progress": `${Math.min(1, Math.max(0, (timer.remaining ?? current.config.restSeconds) / current.config.restSeconds)) * 100}%`,
                            } as CSSProperties
                          }
                        >
                          <span className={styles.timerLabel}>
                            {current.superset ? "Repos après le superset" : "Repos"}
                          </span>
                          <div
                            className={styles.clock}
                            role="timer"
                            aria-label="Temps de repos restant"
                          >
                            {timer.remaining === null
                              ? timeLabel(current.config.restSeconds)
                              : timeLabel(timer.remaining)}
                          </div>
                        </div>
                      </div>
                    </div>
                    {timer.remaining !== null && timer.remaining > 0 ? (
                      <button className={styles.primary} onClick={timer.stop}>
                        Passer le repos
                      </button>
                    ) : (
                      <button
                        className={styles.primary}
                        onClick={() => {
                          const latest = storeRef.current?.active?.exercises.find(
                            (e) => e.id === current.id,
                          );
                          if (!latest || latest.finished) return;
                          const next = completeSet(latest);
                          updateEntry(current.id, () => next);
                          if (next.finished) {
                            timer.stop();
                            setFeedbackEntryId(current.id);
                            setNotice("");
                          } else timer.start(current.config.restSeconds);
                        }}
                      >
                        {completedRoundCount(current) + 1 === current.config.sets
                          ? current.superset
                            ? "Dernier superset terminé ✓"
                            : "Dernière série terminée ✓"
                          : current.superset
                            ? "Superset terminé · démarrer le repos"
                            : "Série terminée · démarrer le repos"}
                      </button>
                    )}
                    <div className={`${styles.actions} ${styles.workoutActions}`}>
                      <button
                        className={styles.textButton}
                        onClick={() => timer.start(current.config.restSeconds)}
                      >
                        {timer.remaining !== null && timer.remaining > 0
                          ? "Recommencer le repos"
                          : "Démarrer le chrono"}
                      </button>
                      <button
                        className={styles.textButton}
                        onClick={() =>
                          setEditing({
                            config: current.config,
                            entryId: current.id,
                            ...(current.superset ? { superset: current.superset } : {}),
                          })
                        }
                      >
                        Modifier les réglages
                      </button>
                      {current.completedSets.length > 0 && (
                        <button
                          className={styles.secondary}
                          onClick={() => {
                            timer.stop();
                            updateEntry(current.id, (e) => ({
                              ...e,
                              completedSets: e.completedSets.slice(0, e.superset ? -2 : -1),
                              completedRounds: e.superset
                                ? Math.max(0, e.completedRounds - 1)
                                : e.completedSets.length - 1,
                              finished: false,
                            }));
                          }}
                        >
                          Annuler la dernière série
                        </button>
                      )}
                      <button
                        className={styles.secondary}
                        onClick={() => {
                          timer.stop();
                          updateEntry(current.id, (e) => ({ ...e, finished: true }));
                          setNotice(
                            "Exercice arrêté. Seules les séries validées seront conservées.",
                          );
                        }}
                      >
                        Arrêter cet exercice
                      </button>
                    </div>
                  </section>
                ) : !confirmFinish ? (
                  <>
                    {supersetDraft && (
                      <section className={styles.panel} aria-label="Premier exercice du superset">
                        <p className={styles.eyebrow}>Superset · premier exercice</p>
                        <h2>{exerciseName(supersetDraft.exerciseId)}</h2>
                        <p className={styles.hint}>
                          {supersetDraft.sets} tours · {loadLabel(supersetDraft)} · repos unique
                          entre les tours
                        </p>
                      </section>
                    )}
                    <Catalog
                      kind={active.kind}
                      favorites={store.favorites}
                      history={store.history}
                      freeSession={active.source !== "recommended"}
                      recoveryTimerVisible={showRecoveryTimer}
                      recoveryDuration={recoveryDuration}
                      recoveryRemaining={timer.remaining}
                      onRecoveryDurationChange={(seconds) => {
                        setRecoveryDuration(seconds);
                        if (timer.remaining !== null && timer.remaining > 0) timer.start(seconds);
                      }}
                      lastConfigFor={(exerciseId) =>
                        lastConfigForExercise(store.history, exerciseId)
                      }
                      onChoose={(config) => {
                        timer.stop();
                        setRecoveryTimerVisible(false);
                        setEditing({
                          config,
                          ...(supersetDraft
                            ? {
                                superset: supersetDraft,
                              }
                            : {}),
                        });
                      }}
                    />
                  </>
                ) : null}
                {!feedbackEntryId && active.source === "recommended" && (
                  <details className={`${styles.recap} ${styles.programRecap}`} open>
                    <summary>Programme de la séance · {active.exercises.length} exercices</summary>
                    <ol className={styles.programList}>
                      {active.exercises.map((entry, index) => {
                        const status = entry.finished
                          ? "Terminé"
                          : entry.id === current?.id
                            ? "En cours"
                            : "À venir";
                        return (
                          <li key={entry.id} data-status={status}>
                            <span>{index + 1}</span>
                            <div>
                              <strong>{exerciseCountLabel(entry)}</strong>
                              <small>
                                {entry.config.sets} {entry.superset ? "tours" : "séries"} · repos{" "}
                                {timeLabel(entry.config.restSeconds)}
                              </small>
                            </div>
                            <em>{status}</em>
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                )}
                {!feedbackEntryId && active.exercises.some((e) => e.finished) && (
                  <details className={styles.recap}>
                    <summary>
                      Dans cette séance · {active.exercises.filter((e) => e.finished).length}{" "}
                      exercice(s) terminé(s)
                    </summary>
                    {active.exercises
                      .filter((e) => e.finished)
                      .map((e) => (
                        <div key={e.id} className={styles.recapRow}>
                          <div>
                            <strong>{exerciseCountLabel(e)}</strong>
                            <p>
                              {completedRoundCount(e)}/{e.config.sets}{" "}
                              {e.superset ? "tours" : "séries"} · {loadLabel(e.config)}
                              {e.superset && ` · ${loadLabel(e.superset)}`}
                            </p>
                          </div>
                          <Star
                            selected={isFavorite(e.config)}
                            label={`Favori : ${exerciseName(e.config.exerciseId)}`}
                            onClick={() => toggleFavorite(e.config)}
                          />
                          {!current && e.completedSets.length > 0 && (
                            <button
                              className={styles.textButton}
                              onClick={() => {
                                setEditing(null);
                                updateEntry(e.id, (entry) => ({
                                  ...entry,
                                  finished: false,
                                  completedSets: entry.completedSets.slice(
                                    0,
                                    entry.superset ? -2 : -1,
                                  ),
                                  completedRounds: entry.superset
                                    ? Math.max(0, entry.completedRounds - 1)
                                    : entry.completedSets.length - 1,
                                }));
                                setNotice("Dernière série annulée.");
                              }}
                            >
                              Annuler la dernière série
                            </button>
                          )}
                        </div>
                      ))}
                  </details>
                )}
                {confirmFinish ? (
                  <section className={styles.confirm} aria-label="Terminer la séance">
                    {sessionFeedbackOpen ? (
                      <FeedbackForm
                        eyebrow="Séance terminée"
                        title="Comment s’est passée votre séance ?"
                        commentPlaceholder="Une remarque sur la séance ?"
                        allowPhotos
                        nextLabel="Enregistrer la séance"
                        onSubmit={saveActiveSession}
                      />
                    ) : (
                      <>
                        <h2>
                          {totalSets ? "Enregistrer cette séance ?" : "Quitter cette séance vide ?"}
                        </h2>
                        <p>
                          {totalSets
                            ? `${totalSets} série(s) validée(s) seront conservées. Les séries non effectuées ne seront pas comptées.`
                            : "Aucune série n’a été validée. Rien ne sera ajouté à l’historique."}
                        </p>
                        <div className={styles.actions}>
                          <button
                            className={styles.primary}
                            onClick={() => {
                              if (totalSets) setSessionFeedbackOpen(true);
                              else saveActiveSession();
                            }}
                          >
                            {totalSets ? "Enregistrer et terminer" : "Quitter la séance"}
                          </button>
                          <button
                            className={styles.secondary}
                            onClick={() => setConfirmFinish(false)}
                          >
                            Continuer ma séance
                          </button>
                          {totalSets > 0 && (
                            <button
                              className={styles.secondary}
                              onClick={() => {
                                update((s) => ({ ...s, active: null }));
                                timer.stop();
                                setConfirmFinish(false);
                                setEditing(null);
                                setSupersetDraft(null);
                                setSessionFeedbackOpen(false);
                                setNotice("Séance quittée sans ajout à l’historique.");
                              }}
                            >
                              Quitter sans enregistrer
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </section>
                ) : null}
              </>
            )}
            {tab === "history" && (
              <>
                <div className={styles.pageHeading}>
                  <h1>Historique</h1>
                </div>
                <button
                  className={`${styles.secondary} ${styles.coachEntry} ${styles.coachProgress}`}
                  type="button"
                  onClick={(event) => openAssistant("progress", event.currentTarget)}
                >
                  <CoachAvatar small />
                  <span>Comprendre ma progression</span>
                </button>
                <div
                  className={`${styles.segment} ${styles.historyFilters}`}
                  role="group"
                  aria-label="Filtrer les séances"
                >
                  {(
                    [
                      ["all", "Tout"],
                      ["mine", "Moi uniquement"],
                      ["friends", "Mes amis"],
                    ] as const
                  ).map(([filter, label]) => (
                    <button
                      key={filter}
                      type="button"
                      aria-pressed={historyFilter === filter}
                      onClick={() => setHistoryFilter(filter)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {detail && editHistory ? (
                  <HistoryEditor
                    key={detail.id}
                    session={detail}
                    onCancel={() => setEditHistory(false)}
                    onSave={(updated) => {
                      update((s) => ({
                        ...s,
                        history: s.history.map((item) => (item.id === updated.id ? updated : item)),
                      }));
                      setEditHistory(false);
                      setNotice("Séance modifiée.");
                    }}
                  />
                ) : detail ? (
                  <>
                    <button
                      className={styles.textButton}
                      onClick={() => {
                        setDetailId(null);
                        setDeleteHistory(false);
                      }}
                    >
                      ← Toutes les séances
                    </button>
                    <section className={styles.panel}>
                      <div className={styles.sectionHeading}>
                        <div>
                          <p className={styles.eyebrow}>{dateTimeLabel(detail.startedAt)}</p>
                          <p
                            className={
                              detailIsFriend ? styles.friendHistoryOwner : styles.historyOwner
                            }
                          >
                            @{detailItem?.username}
                          </p>
                          <h2>
                            {detail.name || sessionLabels[detail.kind]}
                            {detail.feedback && (
                              <span
                                className={`${styles.historyFeedback} ${feedbackColorClass(detail.feedback.mood)}`}
                                title={`Ressenti : ${detail.feedback.mood}`}
                                aria-label={`Ressenti : ${detail.feedback.mood}`}
                              >
                                <FeedbackFace mood={detail.feedback.mood} />
                              </span>
                            )}
                          </h2>
                        </div>
                        {!detailIsFriend && (
                          <Star
                            selected={store.templates.some((t) => t.id === detail.id)}
                            label="Séance favorite"
                            onClick={() => toggleTemplate(detail)}
                          />
                        )}
                      </div>
                      {detail.feedback?.comment.trim() && (
                        <p className={styles.historySessionComment}>{detail.feedback.comment}</p>
                      )}
                      <p className={styles.hint}>
                        {detail.exercises.length} exercices ·{" "}
                        {detail.exercises.reduce((sum, e) => sum + e.completedSets.length, 0)}{" "}
                        séries effectuées · tonnage total : {formatVolume(getSessionVolume(detail))}
                      </p>
                      {detail.feedback?.photos && detail.feedback.photos.length > 0 && (
                        <div
                          className={styles.historyPhotoGallery}
                          aria-label="Photos de la séance"
                        >
                          {detail.feedback.photos.map((photo, index) => (
                            <button
                              key={photo}
                              type="button"
                              className={styles.historyPhotoButton}
                              aria-label={`Agrandir la photo ${index + 1}`}
                              onClick={() =>
                                setPhotoViewer({ photos: detail.feedback?.photos ?? [], index })
                              }
                            >
                              <SportPhoto src={photo} alt={`Photo de la séance ${index + 1}`} />
                            </button>
                          ))}
                        </div>
                      )}
                      {detailIsFriend && detailItem && (
                        <SessionReactions
                          ownerId={detailItem.ownerId}
                          ownerName={detailItem.username}
                          sessionId={detail.id}
                        />
                      )}
                      {detail.exercises.map((e) => {
                        const groups = [e.config, ...(e.superset ? [e.superset] : [])].map(
                          (config) => ({
                            config,
                            sets: e.completedSets.filter(
                              (set) => setExerciseId(e, set) === config.exerciseId,
                            ),
                          }),
                        );
                        return (
                          <div className={styles.historyExercise} key={e.id}>
                            <div className={styles.sectionHeading}>
                              <h3>
                                {exerciseCountLabel(e)}
                                {e.superset && <span className={styles.historyMode}>Superset</span>}
                                {e.pyramid && <span className={styles.historyMode}>Pyramidal</span>}
                                {e.feedback && (
                                  <span
                                    className={`${styles.historyFeedback} ${feedbackColorClass(e.feedback.mood)}`}
                                    title={`Ressenti : ${e.feedback.mood}`}
                                    aria-label={`Ressenti : ${e.feedback.mood}`}
                                  >
                                    <FeedbackFace mood={e.feedback.mood} />
                                  </span>
                                )}
                              </h3>
                              <Star
                                selected={isFavorite(e.config)}
                                label={`Favori : ${exerciseName(e.config.exerciseId)}`}
                                onClick={() => toggleFavorite(e.config)}
                              />
                            </div>
                            <p>
                              {e.superset
                                ? `${equipmentWithGripLabel(e.config)} + ${equipmentWithGripLabel(e.superset)} · repos prévu `
                                : `${equipmentWithGripLabel(e.config)} · repos prévu `}
                              {timeLabel(e.config.restSeconds)}
                            </p>
                            {e.feedback?.comment.trim() && (
                              <p className={styles.historyComment}>{e.feedback.comment}</p>
                            )}
                            <ol>
                              {groups.flatMap(({ config, sets }) => {
                                const first = sets[0];
                                const canCompact =
                                  !e.pyramid &&
                                  !e.superset &&
                                  sets.length > 1 &&
                                  Boolean(first) &&
                                  sets.every(
                                    (set) =>
                                      set.equipment === first!.equipment &&
                                      set.grip === first!.grip &&
                                      set.loadKg === first!.loadKg &&
                                      set.reps === first!.reps,
                                  );
                                if (canCompact) {
                                  return [
                                    <li key={`${config.exerciseId}-compact`}>
                                      <span>{sets.length} séries</span>
                                      <strong>
                                        {equipmentWithGripLabel(first!)} ·{" "}
                                        {loadLabel({
                                          ...config,
                                          equipment: first!.equipment,
                                          loadKg: first!.loadKg,
                                        })}
                                        {first!.reps ? ` · ${first!.reps} rép.` : ""}
                                      </strong>
                                    </li>,
                                  ];
                                }
                                return sets.map((set, index) => (
                                  <li key={`${config.exerciseId}-${index}`}>
                                    <span>
                                      {e.superset ? `${exerciseName(config.exerciseId)} · ` : ""}
                                      Série {index + 1}
                                    </span>
                                    <strong>
                                      {equipmentWithGripLabel(set)} ·{" "}
                                      {loadLabel({
                                        ...config,
                                        equipment: set.equipment,
                                        loadKg: set.loadKg,
                                      })}
                                      {set.reps ? ` · ${set.reps} rép.` : ""}
                                    </strong>
                                  </li>
                                ));
                              })}
                            </ol>
                          </div>
                        );
                      })}
                      {!detailIsFriend && (
                        <>
                          {detail.endedAt && (
                            <button
                              className={styles.secondary}
                              type="button"
                              onClick={(event) =>
                                openAssistant("review", event.currentTarget, detail.id)
                              }
                            >
                              Faire le point sur cette séance
                            </button>
                          )}
                          <button
                            className={styles.primary}
                            onClick={() =>
                              start(
                                detail.kind,
                                detail.exercises.map((e) => ({
                                  config: e.config,
                                  ...(e.superset ? { superset: e.superset } : {}),
                                })),
                              )
                            }
                          >
                            Refaire cette séance
                          </button>
                          <div className={styles.actions}>
                            <button
                              className={styles.textButton}
                              onClick={() => {
                                setEditHistory(true);
                                setDeleteHistory(false);
                              }}
                            >
                              Modifier cette séance
                            </button>
                            <button
                              className={styles.textButton}
                              onClick={() => setDeleteHistory(true)}
                            >
                              Supprimer cette séance
                            </button>
                          </div>
                        </>
                      )}
                      {!detailIsFriend && deleteHistory && (
                        <div className={styles.confirm}>
                          <h3>Supprimer de l’historique ?</h3>
                          <p>Cette séance sera supprimée définitivement.</p>
                          <div className={styles.actions}>
                            <button
                              className={styles.secondary}
                              onClick={() => setDeleteHistory(false)}
                            >
                              Annuler
                            </button>
                            <button
                              className={styles.primary}
                              onClick={() => {
                                update((s) => ({
                                  ...s,
                                  history: s.history.filter((item) => item.id !== detail.id),
                                }));
                                setDetailId(null);
                                setDeleteHistory(false);
                                setNotice("Séance supprimée de l’historique.");
                              }}
                            >
                              Confirmer la suppression
                            </button>
                          </div>
                        </div>
                      )}
                    </section>
                  </>
                ) : historyItems.length ? (
                  <div className={styles.exerciseList}>
                    {historyItems.map((item) => (
                      <button
                        className={`${styles.exerciseRow} ${styles.historyRow} ${item.isFriend ? styles.friendHistoryRow : ""}`}
                        key={`${item.ownerId}:${item.session.id}`}
                        onClick={() => setDetailId(item.session.id)}
                      >
                        <span>
                          <span>{dateTimeLabel(item.session.startedAt)}</span>
                          <span
                            className={
                              item.isFriend ? styles.friendHistoryOwner : styles.historyOwner
                            }
                          >
                            @{item.username}
                          </span>
                          <strong>
                            {item.session.name || sessionLabels[item.session.kind]}
                            {item.session.feedback && (
                              <span
                                className={`${styles.historyFeedback} ${feedbackColorClass(item.session.feedback.mood)}`}
                                title={`Ressenti : ${item.session.feedback.mood}`}
                                aria-label={`Ressenti : ${item.session.feedback.mood}`}
                              >
                                <FeedbackFace mood={item.session.feedback.mood} />
                              </span>
                            )}
                          </strong>
                          {item.session.feedback?.comment.trim() && (
                            <span className={styles.historySummaryComment}>
                              {item.session.feedback.comment}
                            </span>
                          )}
                          <span>
                            {item.session.exercises.length} exercices ·{" "}
                            {item.session.exercises.reduce(
                              (sum, e) => sum + e.completedSets.length,
                              0,
                            )}{" "}
                            séries · {formatVolume(getSessionVolume(item.session))}
                          </span>
                          {item.session.feedback?.photos &&
                            item.session.feedback.photos.length > 0 && (
                              <span
                                className={styles.historyThumbnails}
                                aria-label="Photos de la séance"
                              >
                                {item.session.feedback.photos.map((photo, index) => (
                                  <SportPhoto
                                    key={photo}
                                    src={photo}
                                    alt={`Photo ${index + 1} de la séance`}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setPhotoViewer({
                                        photos: item.session.feedback?.photos ?? [],
                                        index,
                                      });
                                    }}
                                  />
                                ))}
                              </span>
                            )}
                        </span>
                        <span aria-hidden="true">→</span>
                      </button>
                    ))}
                  </div>
                ) : friendHistoryLoading && historyFilter !== "mine" ? (
                  <p role="status" className={styles.emptySmall}>
                    Chargement des séances de vos amis…
                  </p>
                ) : (
                  <div className={styles.empty}>
                    <SportIcon />
                    <h2>
                      {historyFilter === "friends"
                        ? "Aucune séance d’ami"
                        : "Le début de votre carnet"}
                    </h2>
                    <p>
                      {historyFilter === "friends"
                        ? "Les séances de vos amis apparaîtront ici lorsqu’ils auront partagé un entraînement."
                        : "Vos séances terminées apparaîtront ici, avec les exercices, les charges et les séries effectuées."}
                    </p>
                    {historyFilter !== "friends" && (
                      <button className={styles.primary} onClick={() => navigateToTab("training")}>
                        Commencer une séance
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {tab === "stats" && (
              <StatsDashboard
                history={store.history}
                username={cloud.profile?.username}
                onUnderstandProgress={(trigger) => openAssistant("progress", trigger)}
              />
            )}
            {tab === "social" && (
              <>
                <div className={styles.pageHeading}>
                  <h1>Social</h1>
                </div>
                <SportSocial
                  onOpenHistory={(sessionId) => {
                    setDetailId(sessionId);
                    setEditHistory(false);
                    setDeleteHistory(false);
                    navigateToTab("history");
                  }}
                />
              </>
            )}
            {tab === "favorites" && (
              <>
                <div className={styles.pageHeading}>
                  <h1>Vos favoris</h1>
                </div>
                <h2 className={styles.subheading}>
                  Exercices <span>{store.favorites.length}</span>
                </h2>
                {store.favorites.length ? (
                  store.favorites.map((c) => (
                    <div className={styles.favoriteRow} key={configKey(c)}>
                      <div>
                        <h3>{exerciseName(c.exerciseId)}</h3>
                        <ConfigSummary config={c} />
                      </div>
                      <Star
                        selected
                        label={`Retirer le favori ${exerciseName(c.exerciseId)}`}
                        onClick={() => toggleFavorite(c)}
                      />
                      <button
                        className={styles.secondary}
                        onClick={() => {
                          if (storeRef.current?.active) {
                            if (current) {
                              setNotice(
                                "Terminez l’exercice en cours avant d’en ajouter un autre.",
                              );
                              navigateToTab("training");
                              return;
                            }
                            setEditing({ config: c });
                            navigateToTab("training");
                          } else {
                            start(selectedCustomSessionKind());
                            setEditing({ config: c });
                          }
                        }}
                      >
                        Utiliser
                      </button>
                    </div>
                  ))
                ) : (
                  <p className={styles.emptySmall}>
                    Touchez l’étoile d’un exercice pour garder sa charge, ses séries et son repos.
                  </p>
                )}
                <h2 className={styles.subheading}>
                  Séances <span>{store.templates.length}</span>
                </h2>
                {store.templates.length ? (
                  store.templates.map((t) => (
                    <div className={styles.favoriteRow} key={t.id}>
                      <div>
                        <h3>{t.name}</h3>
                        <p>{t.exercises.length} exercices · réglages inclus</p>
                      </div>
                      <Star
                        selected
                        label={`Retirer la séance favorite ${t.name}`}
                        onClick={() =>
                          update((s) => ({
                            ...s,
                            templates: s.templates.filter((item) => item.id !== t.id),
                          }))
                        }
                      />
                      <button
                        className={styles.secondary}
                        onClick={() => start(t.kind, t.exercises)}
                      >
                        Démarrer cette séance
                      </button>
                    </div>
                  ))
                ) : (
                  <p className={styles.emptySmall}>
                    Ajoutez une séance à vos favoris depuis son détail dans l’historique.
                  </p>
                )}
              </>
            )}
          </SportView>
          {assistant && (
            <SportAssistant
              key={`${cloud.session?.user.id ?? "local"}:${assistant.mode}:${assistant.focusSessionId ?? ""}`}
              mode={assistant.mode}
              focusSessionId={assistant.focusSessionId}
              history={store.history}
              hasActiveSession={Boolean(store.active)}
              onClose={() => setAssistant(null)}
              onStart={(template) => {
                if (
                  !cloud.session ||
                  !cloud.profile ||
                  !storeRef.current ||
                  readBlocked ||
                  storeRef.current.active
                )
                  return false;
                start(template.kind, template.exercises, template.name, "recommended");
                return Boolean(storeRef.current.active);
              }}
              onSave={(template) => {
                if (!cloud.session || !cloud.profile || !storeRef.current || readBlocked)
                  return false;
                const templateId = crypto.randomUUID();
                update((currentStore) => ({
                  ...currentStore,
                  templates: [...currentStore.templates, { id: templateId, ...template }],
                }));
                return storeRef.current.templates.some((item) => item.id === templateId);
              }}
            />
          )}
          {exitConfirmation && (
            <div className={styles.exitOverlay} role="presentation">
              <section
                className={styles.exitDialog}
                role="dialog"
                aria-modal="true"
                aria-labelledby="exit-sport-title"
              >
                <p className={styles.eyebrow}>Carnet de sport</p>
                <h2 id="exit-sport-title">Quitter l’application Sport ?</h2>
                <p>Êtes-vous sûr de vouloir revenir à l’accueil AntaVerse et à ses jeux ?</p>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    autoFocus
                    onClick={() => setExitConfirmation(false)}
                  >
                    Annuler
                  </button>
                  <button type="button" className={styles.primary} onClick={() => router.push("/")}>
                    Quitter Sport
                  </button>
                </div>
              </section>
            </div>
          )}
          {photoViewer && (
            <div
              className={styles.photoLightbox}
              role="dialog"
              aria-modal="true"
              aria-label="Photo agrandie"
              onClick={() => setPhotoViewer(null)}
            >
              <button
                type="button"
                className={styles.photoLightboxClose}
                aria-label="Fermer la photo"
                autoFocus
                onClick={() => setPhotoViewer(null)}
              >
                ×
              </button>
              <div
                className={styles.photoLightboxContent}
                onClick={(event) => event.stopPropagation()}
              >
                {photoViewer.photos.length > 1 && (
                  <button
                    type="button"
                    className={styles.photoLightboxNav}
                    aria-label="Photo précédente"
                    onClick={() =>
                      setPhotoViewer((current) =>
                        current
                          ? {
                              ...current,
                              index:
                                (current.index - 1 + current.photos.length) % current.photos.length,
                            }
                          : null,
                      )
                    }
                  >
                    ‹
                  </button>
                )}
                <SportPhoto
                  className={styles.photoLightboxImage}
                  src={photoViewer.photos[photoViewer.index]!}
                  alt={`Photo agrandie ${photoViewer.index + 1}`}
                />
                {photoViewer.photos.length > 1 && (
                  <button
                    type="button"
                    className={styles.photoLightboxNav}
                    aria-label="Photo suivante"
                    onClick={() =>
                      setPhotoViewer((current) =>
                        current
                          ? { ...current, index: (current.index + 1) % current.photos.length }
                          : null,
                      )
                    }
                  >
                    ›
                  </button>
                )}
              </div>
              <p className={styles.photoLightboxCounter}>
                {photoViewer.index + 1} / {photoViewer.photos.length}
              </p>
            </div>
          )}
        </>
      )}
    </main>
  );
}
