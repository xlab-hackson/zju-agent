import type {
  Assignment,
  AuthStatus,
  Course,
  CourseFile,
  CourseMaterial,
  Exam,
  Quiz,
  Semester,
  ServiceKey,
  SubmitAssignmentResult,
  TimetableEntry,
  ZjuCredential
} from "@zju-agent/core";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";

type LoginZjuModule = typeof import("login-zju");
type LoginCapableZjuam = {
  login(): Promise<unknown>;
};

const serviceConstructors: Partial<Record<ServiceKey, keyof LoginZjuModule>> = {
  courses: "COURSES",
  classroom: "CLASSROOM",
  zdbk: "ZDBK",
  form: "FORM",
  yqfkgl: "YQFKGL",
  open: "OPEN",
  cc98: "CC98",
  eta: "ETA",
  apiLib: "APILIB",
  bookingLib: "BOOKINGLIB",
  alt: "ALT"
};

export interface AuthSessionManager {
  setCredential(input: ZjuCredential): Promise<void>;
  validateCredential(): Promise<AuthStatus>;
  getService<T>(key: ServiceKey): Promise<T>;
  clearSessions(): Promise<void>;
  logout(): Promise<void>;
}

type FetchService = {
  fetch(url: string, init?: RequestInit): Promise<Response>;
};

const semestersUrl = "https://courses.zju.edu.cn/api/my-semesters?";
const coursesUrl =
  "https://courses.zju.edu.cn/api/my-courses?conditions=%7B%22status%22:%5B%22ongoing%22,%22notStarted%22%5D,%22keyword%22:%22%22,%22classify_type%22:%22recently_started%22,%22display_studio_list%22:false%7D&fields=id,name,semester_id,course_attributes&page=1&page_size=1000";

export class CoursesServiceAdapter {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly getCoursesService: () => Promise<FetchService>) {}

  async getSemesters(): Promise<Semester[]> {
    const json = await this.fetchJson(semestersUrl);
    const semesters = asArray(getField(json, "semesters"))
      .map(parseSemester)
      .filter((semester): semester is Semester => Boolean(semester));
    return expandActiveCombinedSemesters(semesters);
  }

  async getCourses(): Promise<Course[]> {
    const [semesters, json] = await Promise.all([this.getSemesters(), this.fetchJson(coursesUrl)]);
    const activeSemesterIds = new Set(semesters.filter((semester) => semester.isActive).map((semester) => semester.id));
    return asArray(getField(json, "courses"))
      .map((item) => parseCourse(item, activeSemesterIds))
      .filter((course): course is Course => Boolean(course));
  }

  async getAssignments(courseId?: string): Promise<Assignment[]> {
    const courses = courseId ? (await this.getCourses()).filter((course) => course.id === courseId) : await this.getCourses();
    const results = await Promise.allSettled(activeOrAllCourses(courses).map((course) => this.getAssignmentsForCourse(course)));
    return results
      .flatMap((result) => (result.status === "fulfilled" ? result.value : []))
      .sort((left, right) => (left.deadline ?? "").localeCompare(right.deadline ?? ""));
  }

  async getCourseMaterials(courseId?: string): Promise<CourseMaterial[]> {
    const courses = courseId ? (await this.getCourses()).filter((course) => course.id === courseId) : await this.getCourses();
    const results = await Promise.allSettled(activeOrAllCourses(courses).map((course) => this.getMaterialsForCourse(course)));
    return results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  }

  async getQuizzes(courseId?: string): Promise<Quiz[]> {
    const courses = courseId ? (await this.getCourses()).filter((course) => course.id === courseId) : await this.getCourses();
    const results = await Promise.allSettled(activeOrAllCourses(courses).map((course) => this.getQuizzesForCourse(course)));
    return results
      .flatMap((result) => (result.status === "fulfilled" ? result.value : []))
      .sort((left, right) => (left.deadline ?? "").localeCompare(right.deadline ?? ""));
  }

  async fetchUpload(uploadId: string, options: { preferPdf?: boolean; fileName?: string } = {}): Promise<Response> {
    const isOfficeFile = options.fileName ? /\.(docx?|pptx?|xlsx?)$/i.test(options.fileName) : false;
    const url =
      options.preferPdf === true && isOfficeFile
        ? `https://courses.zju.edu.cn/api/uploads/document/${uploadId}/url?preview=true`
        : `https://courses.zju.edu.cn/api/uploads/${uploadId}/blob`;
    return this.fetchResponse(url);
  }

  async uploadAssignmentFile(filePath: string): Promise<{ uploadId: string; fileName: string; size: number }> {
    const fileStats = await stat(filePath);
    if (!fileStats.isFile()) {
      throw new Error("Assignment upload path is not a file");
    }
    if (fileStats.size <= 0) {
      throw new Error("Assignment upload file is empty");
    }

    const fileName = basename(filePath);
    const createUploadResponse = await this.fetchJson("https://courses.zju.edu.cn/api/uploads", {
      method: "POST",
      body: JSON.stringify({
        embed_material_type: "",
        is_marked_attachment: false,
        is_scorm: false,
        is_wmpkg: false,
        name: fileName,
        parent_id: 0,
        parent_type: null,
        size: fileStats.size,
        source: ""
      }),
      headers: {
        "content-type": "application/json"
      }
    });

    const errors = getField(createUploadResponse, "errors");
    if (errors && typeof errors === "object") {
      throw new Error("Assignment upload create request failed");
    }
    const uploadUrl = stringField(createUploadResponse, "upload_url");
    const uploadId = getField(createUploadResponse, "id");
    const uploadName = stringField(createUploadResponse, "name") ?? fileName;
    if (!uploadUrl || (typeof uploadId !== "number" && typeof uploadId !== "string")) {
      throw new Error("Assignment upload create response is missing upload_url or id");
    }

    const fileContent = await readFile(filePath);
    const formData = new FormData();
    formData.append("file", new Blob([fileContent]), uploadName);
    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      body: formData
    });
    if (!uploadResponse.ok) {
      throw new Error(`Assignment file upload failed with status ${uploadResponse.status}`);
    }

    return {
      uploadId: String(uploadId),
      fileName: uploadName,
      size: fileStats.size
    };
  }

  async submitAssignment(input: { assignmentId: string; uploadId: string; comment?: string }): Promise<SubmitAssignmentResult> {
    const comment = input.comment ? `<p>${escapeHtml(input.comment)}<br></p>` : "";
    const response = await this.fetchJson(`https://courses.zju.edu.cn/api/course/activities/${input.assignmentId}/submissions`, {
      method: "POST",
      body: JSON.stringify({
        comment,
        is_draft: false,
        mode: "normal",
        other_resources: [],
        slides: [],
        uploads: [Number.isNaN(Number(input.uploadId)) ? input.uploadId : Number(input.uploadId)],
        uploads_in_rich_text: []
      }),
      headers: {
        "content-type": "application/json"
      }
    });
    if (Array.isArray(getField(response, "errors"))) {
      throw new Error("Assignment submission failed");
    }
    return {
      assignmentId: input.assignmentId,
      uploadId: input.uploadId,
      submitted: true
    };
  }

  private async getAssignmentsForCourse(course: Course): Promise<Assignment[]> {
    const json = await this.fetchJson(
      `https://courses.zju.edu.cn/api/courses/${course.id}/homework-activities?page=1&page_size=1000`
    );
    return asArray(getField(json, "homework_activities"))
      .map((item) => parseAssignment(item, course))
      .filter((assignment): assignment is Assignment => Boolean(assignment));
  }

  private async getMaterialsForCourse(course: Course): Promise<CourseMaterial[]> {
    const json = await this.fetchJson(
      `https://courses.zju.edu.cn/api/course/${course.id}/coursewares?conditions=%7B%22category%22:null,%22itemsSortBy%22:%7B%22predicate%22:%22chapter%22,%22reverse%22:false%7D,%22ignore_activity_types%22:%5B%22lesson%22%5D%7D&page=1&page_size=1000`
    );
    return asArray(getField(json, "activities"))
      .map((item) => parseCourseMaterial(item, course))
      .filter((material): material is CourseMaterial => Boolean(material));
  }

  private async getQuizzesForCourse(course: Course): Promise<Quiz[]> {
    const json = await this.fetchJson(`https://courses.zju.edu.cn/api/courses/${course.id}/exam-list?page=1&page_size=100`);
    return asArray(getField(json, "exams"))
      .map((item) => parseQuiz(item, course))
      .filter((quiz): quiz is Quiz => Boolean(quiz));
  }

  private async fetchJson(url: string, init?: RequestInit): Promise<unknown> {
    return this.fetchResponse(url, init).then((response) => response.json() as Promise<unknown>);
  }

  private async fetchResponse(url: string, init?: RequestInit): Promise<Response> {
    return this.enqueue(async () => {
      const service = await this.getCoursesService();
      const response = await withoutLoginZjuConsole(() => service.fetch(url, init));
      if (!response.ok) {
        throw new Error(`Courses request failed with status ${response.status}`);
      }
      return response;
    });
  }

  private async enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

export class ZdbkServiceAdapter {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly getZdbkService: () => Promise<FetchService>,
    private readonly getUsername: () => string | null
  ) {}

  async getExams(activeSemesters: Semester[] = []): Promise<Exam[]> {
    const username = this.getUsername();
    if (!username) {
      throw new Error("ZJU username is not configured");
    }

    const activeSemesterCodes = buildZdbkSemesterCodes(activeSemesters);
    const url = `https://zdbk.zju.edu.cn/jwglxt/xskscx/kscx_cxXsgrksIndex.html?doType=query&gnmkdm=N509070&layout=default&su=${encodeURIComponent(username)}#`;
    const response = await this.fetchJson(url, {
      method: "POST",
      body: new URLSearchParams({
        _search: "false",
        nd: String(Date.now()),
        "queryModel.showCount": "100",
        "queryModel.currentPage": "1",
        "queryModel.sortName": "xkkh",
        "queryModel.sortOrder": "desc",
        time: "0"
      }),
      headers: {
        "content-type": "application/x-www-form-urlencoded;charset=UTF-8"
      }
    });

    const exams = asArray(getField(response, "items")).flatMap((item) => parseZdbkExamPair(item, activeSemesterCodes));
    return uniqueExams(exams).sort((left, right) => (left.time ?? "").localeCompare(right.time ?? ""));
  }

  async getTimetable(): Promise<TimetableEntry[]> {
    throw new Error("ZDBK timetable adapter is not implemented yet");
  }

  private async fetchJson(url: string, init?: RequestInit): Promise<unknown> {
    return this.enqueue(async () => {
      const service = await this.getZdbkService();
      const response = await withoutLoginZjuConsole(() => service.fetch(url, init));
      if (!response.ok) {
        throw new Error(`ZDBK request failed with status ${response.status}`);
      }
      return response.json() as Promise<unknown>;
    });
  }

  private async enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

export class InMemoryAuthSessionManager implements AuthSessionManager {
  private credential: ZjuCredential | null = null;
  private zjuam: unknown | null = null;
  private readonly services = new Map<ServiceKey, unknown>();

  async setCredential(input: ZjuCredential): Promise<void> {
    this.credential = input;
    await this.clearSessions();
  }

  async validateCredential(): Promise<AuthStatus> {
    try {
      const zjuam = (await this.getZjuam()) as LoginCapableZjuam;
      await withoutLoginZjuConsole(() => zjuam.login());
      const status: AuthStatus = {
        ok: true,
        services: { zjuam: true }
      };
      if (this.credential?.username) {
        status.username = maskUsername(this.credential.username);
      }
      return status;
    } catch (error) {
      const status: AuthStatus = {
        ok: false,
        message: error instanceof Error ? sanitizeAuthError(error.message) : "ZJU authentication failed",
        services: { zjuam: false }
      };
      if (this.credential?.username) {
        status.username = maskUsername(this.credential.username);
      }
      return status;
    }
  }

  async getService<T>(key: ServiceKey): Promise<T> {
    if (key === "zjuam") {
      return (await this.getZjuam()) as T;
    }

    const existing = this.services.get(key);
    if (existing) {
      return existing as T;
    }

    const loginZju = await importLoginZjuQuietly();
    const constructorName = serviceConstructors[key];
    if (!constructorName) {
      throw new Error(`Unsupported ZJU service: ${key}`);
    }

    const ServiceConstructor = loginZju[constructorName] as new (am: unknown) => T;
    const service = new ServiceConstructor(await this.getZjuam());
    this.services.set(key, service);
    return service;
  }

  getUsername(): string | null {
    return this.credential?.username ?? null;
  }

  async clearSessions(): Promise<void> {
    this.zjuam = null;
    this.services.clear();
  }

  async logout(): Promise<void> {
    this.credential = null;
    await this.clearSessions();
  }

  private async getZjuam(): Promise<unknown> {
    if (this.zjuam) {
      return this.zjuam;
    }
    if (!this.credential) {
      throw new Error("ZJU credential has not been configured");
    }

    const { ZJUAM } = await importLoginZjuQuietly();
    this.zjuam = new ZJUAM(this.credential.username, this.credential.password);
    return this.zjuam;
  }
}

function sanitizeAuthError(message: string): string {
  return message.replace(/password=[^&\s]+/gi, "password=<redacted>").replace(/cookie=[^&\s]+/gi, "cookie=<redacted>");
}

function maskUsername(username: string): string {
  if (username.length <= 4) {
    return "****";
  }
  return `${username.slice(0, 2)}****${username.slice(-2)}`;
}

async function withoutLoginZjuConsole<T>(fn: () => Promise<T>): Promise<T> {
  const originalLog = console.log;
  const originalError = console.error;
  try {
    console.log = () => undefined;
    console.error = () => undefined;
    return await fn();
  } finally {
    console.log = originalLog;
    console.error = originalError;
  }
}

async function importLoginZjuQuietly(): Promise<LoginZjuModule> {
  return withoutLoginZjuConsole(() => import("login-zju"));
}

function parseSemester(item: unknown): Semester | null {
  const id = getField(item, "id");
  const name = getField(item, "name");
  if ((typeof id !== "number" && typeof id !== "string") || typeof name !== "string") {
    return null;
  }
  return {
    id: String(id),
    name,
    isActive: getField(item, "is_active") === true
  };
}

function expandActiveCombinedSemesters(semesters: Semester[]): Semester[] {
  const activeCombined = semesters.find((semester) => {
    const { term } = parseSemesterName(semester.name);
    return semester.isActive && (term === "春夏" || term === "秋冬");
  });
  if (!activeCombined) {
    return semesters;
  }

  const { year, term } = parseSemesterName(activeCombined.name);
  const includedTerms = term === "春夏" ? new Set(["春", "夏", "春夏"]) : new Set(["秋", "冬", "秋冬"]);
  return semesters.map((semester) => {
    const parsed = parseSemesterName(semester.name);
    return parsed.year === year && includedTerms.has(parsed.term) ? { ...semester, isActive: true } : semester;
  });
}

function parseSemesterName(name: string): { year: string; term: string } {
  return {
    year: name.slice(0, 9),
    term: name.slice(9)
  };
}

function parseCourse(item: unknown, activeSemesterIds: Set<string>): Course | null {
  const id = getField(item, "id");
  const name = getField(item, "name");
  const semesterId = getField(item, "semester_id");
  if ((typeof id !== "number" && typeof id !== "string") || typeof name !== "string") {
    return null;
  }
  const normalizedSemesterId = semesterId === undefined || semesterId === null ? "" : String(semesterId);
  const courseAttributes = getField(item, "course_attributes");
  const teachingClassName = getField(courseAttributes, "teaching_class_name");
  const course: Course = {
    id: String(id),
    name,
    semesterId: normalizedSemesterId,
    isActive: activeSemesterIds.has(normalizedSemesterId)
  };
  if (typeof teachingClassName === "string") {
    course.teachingClassName = teachingClassName;
  }
  return course;
}

function activeOrAllCourses(courses: Course[]): Course[] {
  const activeCourses = courses.filter((course) => course.isActive);
  return activeCourses.length > 0 ? activeCourses : courses;
}

function parseAssignment(item: unknown, course: Course): Assignment | null {
  if (getField(item, "is_closed") === true) {
    return null;
  }
  const id = getField(item, "id");
  const title = getField(item, "title");
  if ((typeof id !== "number" && typeof id !== "string") || typeof title !== "string") {
    return null;
  }
  const data = getField(item, "data");
  const description = getField(data, "description");
  const assignment: Assignment = {
    id: String(id),
    courseId: course.id,
    courseName: course.name,
    title,
    submitted: getField(item, "submitted") === true,
    attachments: asArray(getField(item, "uploads")).map(parseCourseFile).filter((file): file is CourseFile => Boolean(file))
  };
  const deadline = stringField(item, "deadline");
  if (deadline) {
    assignment.deadline = deadline;
  }
  if (typeof description === "string") {
    assignment.description = description;
  }
  return assignment;
}

function parseCourseMaterial(item: unknown, course: Course): CourseMaterial | null {
  const id = getField(item, "id");
  const title = getField(item, "title");
  if ((typeof id !== "number" && typeof id !== "string") || typeof title !== "string") {
    return null;
  }
  return {
    id: String(id),
    courseId: course.id,
    courseName: course.name,
    title,
    files: asArray(getField(item, "uploads")).map(parseCourseFile).filter((file): file is CourseFile => Boolean(file))
  };
}

function parseQuiz(item: unknown, course: Course): Quiz | null {
  if (getField(item, "is_closed") === true) {
    return null;
  }
  const id = getField(item, "id");
  const title = getField(item, "title");
  if ((typeof id !== "number" && typeof id !== "string") || typeof title !== "string") {
    return null;
  }

  const quiz: Quiz = {
    id: String(id),
    courseId: course.id,
    courseName: course.name,
    title,
    submitted: Number(getField(item, "submission_count") ?? 0) > 0,
    url: `https://courses.zju.edu.cn/course/${course.id}/learning-activity#/exam/${id}`
  };
  const deadline = stringField(item, "end_time");
  if (deadline) {
    quiz.deadline = deadline;
  }
  return quiz;
}

function parseCourseFile(item: unknown): CourseFile | null {
  const id = getField(item, "id");
  const name = getField(item, "name");
  if ((typeof id !== "number" && typeof id !== "string") || typeof name !== "string") {
    return null;
  }
  const referenceId = getField(item, "reference_id");
  const size = getField(item, "size");
  const mimeType = getField(item, "mime_type");
  const file: CourseFile = {
    id: String(id),
    name: name.trim()
  };
  if (referenceId !== undefined && referenceId !== null) {
    file.referenceId = String(referenceId);
  }
  if (typeof size === "number") {
    file.size = size;
  }
  if (typeof mimeType === "string") {
    file.mimeType = mimeType;
  }
  return file;
}

function parseZdbkExamPair(item: unknown, activeSemesterCodes: Set<string>): Exam[] {
  if (!matchesZdbkSemester(item, activeSemesterCodes)) {
    return [];
  }

  const courseName = stringField(item, "kcmc");
  if (!courseName) {
    return [];
  }

  const finalExam = parseZdbkExam(item, {
    courseName,
    timeField: "kssj",
    locationField: "jsmc",
    seatField: "zwxh"
  });
  const midtermExam = parseZdbkExam(item, {
    courseName,
    timeField: "qzkssj",
    locationField: "qzjsmc",
    seatField: "qzzwxh"
  });
  return [finalExam, midtermExam].filter((exam): exam is Exam => Boolean(exam));
}

function parseZdbkExam(
  item: unknown,
  fields: { courseName: string; timeField: string; locationField: string; seatField: string }
): Exam | null {
  const time = stringField(item, fields.timeField);
  if (!time) {
    return null;
  }
  const exam: Exam = {
    id: `${fields.courseName}-${time}-${fields.timeField}`,
    courseName: fields.courseName,
    time
  };
  const location = stringField(item, fields.locationField);
  if (location) {
    exam.location = location;
  }
  const seat = stringField(item, fields.seatField);
  if (seat) {
    exam.seat = seat;
  }
  const semester = parseZdbkSemesterCode(item);
  if (semester) {
    exam.semester = semester;
  }
  return exam;
}

function matchesZdbkSemester(item: unknown, activeSemesterCodes: Set<string>): boolean {
  if (activeSemesterCodes.size === 0) {
    return true;
  }
  const semester = parseZdbkSemesterCode(item);
  return semester ? activeSemesterCodes.has(semester) : true;
}

function parseZdbkSemesterCode(item: unknown): string | undefined {
  const xkkh = stringField(item, "xkkh");
  if (!xkkh || xkkh.length < 12) {
    return undefined;
  }
  return xkkh.slice(1, 12);
}

function buildZdbkSemesterCodes(semesters: Semester[]): Set<string> {
  const codes = new Set<string>();
  for (const semester of semesters.filter((item) => item.isActive)) {
    const { year, term } = parseSemesterName(semester.name);
    const zdbkTerm = ["春", "夏", "春夏"].includes(term) ? "2" : ["秋", "冬", "秋冬", "短"].includes(term) ? "1" : "";
    if (zdbkTerm) {
      codes.add(`${year}-${zdbkTerm}`);
    }
  }
  return codes;
}

function uniqueExams(exams: Exam[]): Exam[] {
  const seen = new Set<string>();
  return exams.filter((exam) => {
    const key = `${exam.courseName}|${exam.time ?? ""}|${exam.location ?? ""}|${exam.seat ?? ""}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function getField(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null && key in value ? (value as Record<string, unknown>)[key] : undefined;
}

function stringField(value: unknown, key: string): string | undefined {
  const field = getField(value, key);
  return typeof field === "string" ? field : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
