import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { historyFile } from "./task-history.mjs";
import { externalListEdit, legacyTasks } from "./current-tasks-markdown.mjs";
import {
  archiveTaskCase, blogTaskMarkdown, completionReviewNotes, createTaskCase, currentTasksExpected, differentTaskNoteMarkdown,
  iconizeFixture, notePathCopy, projectLinkCase, renameTaskCase, sourceNotePaths, taskFileMove, taskNoteMarkdown, transferTaskCase,
} from "./scaffold-data.mjs";

const require = createRequire(import.meta.url);

export function createClipboardFixture() {
  const copied = [];
  const clipboard = { async writeText(value) { copied.push(value); } };
  return { clipboard, copied };
}

export function appendExternalListEdit(controls) {
  controls.markdown = `${controls.markdown}${externalListEdit}`;
}
const project = fileURLToPath(new URL("../../", import.meta.url));
const { viewTitle } = currentTasksExpected;
const { note: { title, link, notePath } } = projectLinkCase;
const projectLinks = [title, link];
const { second, replacement, blog, blogTask } = completionReviewNotes;

function taskFile(path) {
  return { path, stat: { ctime: 0, mtime: 0, size: taskNoteMarkdown.length } };
}

function parseTaskFrontmatter(text) {
  const pairs = [...text.matchAll(/^(\w+): (.*)$/gm)].map(([, key, value]) =>
    [key, value.startsWith('"') ? JSON.parse(value) : key === "recurring" && value === "true" ? true : value]);
  return Object.fromEntries(pairs);
}

export async function createCurrentTasksFixture({
  settings = {}, taskNotePath = renameTaskCase.oldPath, secondTaskNotePath = second.path, replacementNotePath = replacement.path,
} = {}) {
  const { outputFiles: [bundle] } = await build({
    absWorkingDir: project,
    entryPoints: ["src/main.ts"],
    bundle: true,
    format: "cjs",
    platform: "node",
    external: ["obsidian", "react", "react-dom", "zod"],
    write: false,
  });

  let ribbonClick;
  const views = new Map();
  const leaves = [];
  const mounts = [];
  const notices = [];
  const listeners = new Map();
  const openedNotes = [];
  const writes = [];
  const renames = [];
  const createdNotes = new Map();
  const trashed = [];
  const createdFolders = new Map();
  const source = taskFile(sourceNotePaths.legacy);
  const renamedSource = taskFile(sourceNotePaths.renamed);
  const note = taskFile(taskNotePath);
  const taskAttachment = taskFile(notePathCopy.attachment);
  const secondNote = taskFile(secondTaskNotePath);
  const replacementNote = taskFile(replacementNotePath);
  const blogTaskNote = taskFile(blogTask.path);
  const blogNote = { path: blog.path };
  const projectNote = { path: notePath };
  const inbox = { path: createTaskCase.inboxPath, children: [] };
  const work = { path: taskFileMove.workFolder, children: [] };
  const originalFolder = { path: taskNotePath.slice(0, taskNotePath.lastIndexOf("/")), children: [] };
  const blogWork = { path: taskFileMove.blogWorkFolder, children: [] };
  const archive = { path: archiveTaskCase.folder, children: [] };
  const blogInbox = { path: transferTaskCase.inboxPath, children: [] };
  const controls = {
    iconize: iconizeFixture.defaultIcons,
    markdown: legacyTasks,
    sourceAvailable: true,
    renamedSourceAvailable: false,
    nextRead: undefined,
    failNextOpen: false,
    failNextNoteOpen: false,
    taskMarkdown: taskNoteMarkdown,
    secondTaskMarkdown: differentTaskNoteMarkdown,
    secondLinkDestination: secondNote,
    shortLinkDestination: note,
    projectLinkDestination: projectNote,
    beforeReadSource: undefined,
    afterReadTask: undefined,
    afterTaskSnapshot: undefined,
    beforeCheckPath: undefined,
    beforeProcess: undefined,
    unindexedPaths: [],
    archiveAvailable: true,
    systemTrashAvailable: true,
    windowsTrashBasePath: undefined,
    workAvailable: true,
    renameFailure: false,
    renameLinkFailure: false,
    updateLinksAfterRename: true,
    beforeRenameLinks: undefined,
    frontmatterFailure: false,
    afterFrontmatter: undefined,
  };
  const noteReaders = new Map([
    [note, () => controls.taskMarkdown],
    [secondNote, () => controls.secondTaskMarkdown],
    [replacementNote, () => differentTaskNoteMarkdown],
    [blogTaskNote, () => blogTaskMarkdown],
  ]);
  const relatedNotes = new Map([
    projectNote, blogNote, taskAttachment, ...noteReaders.keys(),
  ].map((file) => [file.path, file]));
  const readTaskNote = (file) => noteReaders.get(file)?.();
  let activeLeaf;

  class Plugin {
    constructor(app) {
      this.app = app;
    }

    async loadData() {
      return structuredClone(settings.data);
    }

    async saveData(data) {
      await settings.beforeSave?.(data);
      settings.data = structuredClone(data);
    }

    registerView(type, makeView) {
      views.set(type, makeView);
    }

    addRibbonIcon(_icon, title, onClick) {
      assert.equal(title, viewTitle);
      ribbonClick = onClick;
    }
  }

  class ItemView {
    navigation = false;

    constructor(leaf) {
      this.app = leaf.app;
      this.leaf = leaf;
      this.contentEl = { scrollTop: 0, querySelector: () => null, ownerDocument: { defaultView: { history: { back: () => leaf.goBack() } } } };
    }

    getState() {
      return {};
    }

    async setState() {}

    getEphemeralState() {
      return {};
    }

    setEphemeralState() {}
  }

  class Notice {
    constructor(message) {
      notices.push(message);
    }
  }

  class FileSystemAdapter {
    getFullPath(path) {
      return `${notePathCopy.root}\\${path.replaceAll("/", "\\")}`;
    }
  }

  const workspace = {
    getLeavesOfType(type) {
      return leaves.filter((leaf) => leaf.view?.getViewType() === type);
    },
    getLeaf(kind) {
      assert.equal(kind, "tab");
      const leaf = {
        app,
        history: [],
        forwardHistory: [],
        pinned: false,
        getViewState() {
          if (!this.view) return this.noteState;
          return {
            type: this.view.getViewType(),
            state: this.view.getState(),
            pinned: this.pinned,
            ephemeralState: this.view.getEphemeralState(),
          };
        },
        async setViewState({ type, state, popstate }, ephemeralState) {
          await Promise.resolve();
          if (controls.failNextOpen) {
            controls.failNextOpen = false;
            throw new Error("Вкладка недоступна");
          }
          const previous = this.getViewState();
          const canReuseView = this.view?.getViewType() === type;
          if (!canReuseView) {
            await this.view?.onClose?.();
            this.view = views.get(type)?.(this);
            await this.view?.onOpen();
          }
          this.noteState = this.view ? undefined : { type, state };
          const result = { history: !canReuseView };
          await this.view?.setState(state ?? {}, result);
          if (ephemeralState) this.view?.setEphemeralState(ephemeralState);
          if (result.history && previous && !popstate) {
            this.history.push(previous);
            this.forwardHistory.length = 0;
          }
        },
        detach() {
          leaves.splice(leaves.indexOf(this), 1);
        },
        async openFile(file, { active } = {}) {
          if (controls.failNextNoteOpen) {
            controls.failNextNoteOpen = false;
            throw new Error("Заметка недоступна");
          }
          openedNotes.push(file.path);
          await this.setViewState({ type: "markdown", state: { file: file.path } });
          if (active) activeLeaf = this;
        },
        async goBack() {
          const previous = this.history.pop();
          if (!previous) return;
          this.forwardHistory.push(this.getViewState());
          await this.setViewState({ ...previous, popstate: true }, previous.ephemeralState);
        },
        async goForward() {
          const next = this.forwardHistory.pop();
          if (!next) return;
          this.history.push(this.getViewState());
          await this.setViewState({ ...next, popstate: true }, next.ephemeralState);
        },
      };
      Object.defineProperties(leaf.history, {
        backHistory: { get: () => leaf.history.map((state) => ({ state })) },
        go: { value: (offset) => offset < 0 ? leaf.goBack() : leaf.goForward() },
      });
      leaves.push(leaf);
      return leaf;
    },
    async revealLeaf(leaf) {
      activeLeaf = leaf;
    },
  };

  const stagedTrash = new Map();
  const stagedSessions = new Map();
  const vault = {
    configDir: ".obsidian",
    adapter: Object.assign(new FileSystemAdapter(), {
      getBasePath() {
        return controls.windowsTrashBasePath;
      },
      async trashSystem(path) {
        if (!controls.systemTrashAvailable) return false;
        const staged = stagedTrash.get(path);
        if (staged) {
          trashed.push({ path: staged.originalPath, file: staged.file, markdown: staged.markdown });
          stagedTrash.delete(path);
          return true;
        }
        const file = vault.getFileByPath(path);
        if (!file) return false;
        trashed.push({ path, file, markdown: await vault.read(file) });
        createdNotes.delete(path);
        relatedNotes.delete(path);
        emit("delete", file);
        return true;
      },
      async exists(path) {
        await controls.beforeCheckPath?.(path);
        const comparable = path.toLowerCase();
        return stagedTrash.has(path) || stagedSessions.has(path) || Boolean(vault.getAbstractFileByPath(path)) ||
          controls.unindexedPaths.some((entry) => entry.toLowerCase() === comparable);
      },
      async rename(path, destination) {
        const staged = stagedTrash.get(path);
        if (staged) {
          assert.equal(vault.getAbstractFileByPath(destination), null);
          const { file, entry } = staged;
          file.path = destination;
          if (entry) createdNotes.set(destination, entry);
          else relatedNotes.set(destination, file);
          stagedTrash.delete(path);
          emit("create", file);
          return;
        }
        const file = vault.getFileByPath(path);
        assert.ok(file);
        const entry = createdNotes.get(path);
        const markdown = await vault.read(file);
        stagedTrash.set(destination, { originalPath: path, file, markdown, entry });
        createdNotes.delete(path);
        relatedNotes.delete(path);
        emit("delete", file);
      },
      async copy(path, destination) {
        assert.equal(vault.getAbstractFileByPath(destination), null);
        const markdown = stagedTrash.get(path)?.markdown ?? stagedSessions.get(path);
        assert.notEqual(markdown, undefined);
        await vault.create(destination, markdown);
        emit("create", vault.getFileByPath(destination));
      },
      async remove(path) {
        assert.ok(stagedTrash.delete(path) || stagedSessions.delete(path));
      },
      async write(path, markdown) {
        assert.equal(stagedSessions.has(path), false);
        stagedSessions.set(path, markdown);
      },
      async read(path) {
        const staged = stagedTrash.get(path);
        if (staged) return staged.markdown;
        const session = stagedSessions.get(path);
        if (session !== undefined) return session;
        const file = vault.getFileByPath(path);
        if (file) return vault.read(file);
        assert.equal(path, ".obsidian/plugins/obsidian-icon-folder/data.json");
        if (!controls.iconize) throw new Error("Iconize data unavailable");
        return JSON.stringify(controls.iconize);
      },
    }),
    getFolderByPath(path) {
      if (createdFolders.has(path)) return createdFolders.get(path);
      if (path === archive.path) return controls.archiveAvailable ? archive : null;
      if (path === work.path) return controls.workAvailable ? work : null;
      if (path === blogWork.path) return blogWork;
      if (path === inbox.path) return inbox;
      if (path === blogInbox.path) return blogInbox;
      return path === originalFolder.path ? originalFolder : null;
    },
    getAbstractFileByPath(path) {
      return this.getFileByPath(path) ?? this.getFolderByPath(path);
    },
    getFileByPath(path) {
      if (controls.renamedSourceAvailable && renamedSource.path === path) return renamedSource;
      if (controls.sourceAvailable && source.path === path) return source;
      return createdNotes.get(path)?.file ?? relatedNotes.get(path) ?? null;
    },
    async create(path, markdown) {
      assert.equal(this.getAbstractFileByPath(path), null);
      const file = taskFile(path);
      createdNotes.set(path, { file, markdown });
      return file;
    },
    async rename(file, path) {
      if (controls.renameFailure) throw new Error("Filesystem rejected rename");
      assert.equal(vault.getAbstractFileByPath(path), null);
      const { path: previous } = file;
      const entry = createdNotes.get(previous);
      if (entry) {
        createdNotes.delete(previous);
        createdNotes.set(path, entry);
      } else {
        relatedNotes.delete(previous);
        relatedNotes.set(path, file);
      }
      file.path = path;
      renames.push(path);
      emit("rename", file, previous);
    },
    async createFolder(path) {
      assert.equal(this.getAbstractFileByPath(path), null);
      const folder = { path, children: [] };
      createdFolders.set(path, folder);
      return folder;
    },
    async cachedRead(file) {
      controls.onRead?.(file);
      const taskText = createdNotes.get(file.path)?.markdown ?? readTaskNote(file);
      if (taskText !== undefined) {
        await controls.afterTaskSnapshot?.(file);
        return taskText;
      }
      const pending = controls.nextRead;
      controls.nextRead = undefined;
      return pending ?? controls.markdown;
    },
    async read(file) {
      controls.onRead?.(file);
      if (file === source || file === renamedSource) {
        await controls.beforeReadSource?.();
        const pending = controls.nextRead;
        controls.nextRead = undefined;
        if (pending) return pending;
      }
      const markdown = createdNotes.get(file.path)?.markdown ?? readTaskNote(file) ?? controls.markdown;
      await controls.afterTaskSnapshot?.(file);
      if (file === note) await controls.afterReadTask?.();
      return markdown;
    },
    async process(file, update) {
      const created = createdNotes.get(file.path);
      if (created) {
        await controls.beforeProcessHistory?.(file);
        const next = update(created.markdown);
        if (next !== created.markdown) {
          file.stat.mtime++;
          file.stat.size = next.length;
          created.markdown = next;
        }
        return created.markdown;
      }
      assert.ok(file === source || file === renamedSource);
      await controls.beforeProcess?.();
      const previous = controls.markdown;
      const next = update(previous);
      await controls.afterSourceCallback?.();
      if (next !== previous) writes.push(next);
      controls.markdown = next;
      await controls.afterSourceWrite?.();
      return next;
    },
    on(event, callback) {
      const ref = { event, callback };
      listeners.set(ref, callback);
      return ref;
    },
    offref(ref) {
      listeners.delete(ref);
    },
  };
  const emit = (event, file, oldPath) => {
    for (const [ref, callback] of listeners) {
      if (ref.event === event) callback(file, oldPath);
    }
  };
  const emitModify = (file = source) => {
    emit("modify", file);
    return new Promise(setImmediate);
  };
  const emitCreate = (file) => {
    emit("create", file);
    return new Promise(setImmediate);
  };
  const emitDelete = (file) => {
    emit("delete", file);
    return new Promise(setImmediate);
  };

  const module = { exports: {} };
  runInNewContext(bundle.text, {
    module,
    exports: module.exports,
    crypto: webcrypto,
    TextEncoder,
    console: { error() {} },
    require(name) {
      if (name === "obsidian") {
        return {
          FileSystemAdapter,
          Platform: { get isWin() { return controls.windowsTrashBasePath !== undefined; } },
          Plugin, ItemView, Notice,
          parseLinktext(link) {
            const fragmentStart = link.indexOf("#");
            return fragmentStart === -1
              ? { path: link, subpath: "" }
              : { path: link.slice(0, fragmentStart), subpath: link.slice(fragmentStart) };
          },
          getFrontMatterInfo: (text) => ({ exists: true, frontmatter: text.split("---")[1] }),
          parseYaml: parseTaskFrontmatter,
        };
      }
      if (name === "react-dom/client") {
        return {
          createRoot() {
            const mount = {
              render(element) {
                this.element = element;
                this.markup = renderToStaticMarkup(element);
              },
              unmount() {
                this.closed = true;
              },
            };
            mounts.push(mount);
            return mount;
          },
        };
      }
      return require(name);
    },
  });

  const metadataCache = {
    on(event, callback) {
      metadataListeners.set(callback, event);
      return callback;
    },
    offref(ref) {
      metadataListeners.delete(ref);
    },
    getFirstLinkpathDest(link, from) {
      controls.onResolveLink?.(link, from);
      assert.ok([source.path, renamedSource.path, historyFile].includes(from));
      if (projectLinks.includes(link)) return controls.projectLinkDestination;
      if (link === second.link) return controls.secondLinkDestination;
      if (link === blog.link) return blogNote;
      if (link === blogTask.link) return blogTaskNote;
      if (link === "Черновик") return controls.shortLinkDestination;
      if (indexedFiles.has(link)) return indexedFiles.get(link);
      const created = createdNotes.get(link) ?? createdNotes.get(`${link}.md`);
      if (created) return created.file;
      return relatedNotes.get(link) ?? relatedNotes.get(`${link}.md`) ?? null;
    },
  };
  const metadataListeners = new Map();
  const indexedFiles = new Map();
  const emitIndexed = (shortName, file) => {
    indexedFiles.set(shortName, file);
    for (const [callback, event] of metadataListeners) if (event === "changed") callback(file);
    return new Promise(setImmediate);
  };
  const fileManager = {
    async processFrontMatter(file, update) {
      if (controls.frontmatterFailure) throw new Error("Properties rejected");
      const entry = createdNotes.get(file.path);
      const markdown = entry?.markdown ?? readTaskNote(file);
      const [, frontmatter, body] = /^---\n([\s\S]*?)\n---([\s\S]*)$/u.exec(markdown);
      const properties = parseTaskFrontmatter(frontmatter);
      update(properties);
      const nextProperties = Object.entries(properties).map(([key, value]) => `${key}: ${value}`).join("\n");
      const next = `---\n${nextProperties}\n---${body}`;
      if (entry) entry.markdown = next;
      else if (file === note) controls.taskMarkdown = next;
      else if (file === secondNote) controls.secondTaskMarkdown = next;
      else throw new Error("Unexpected task file");
      if (next === markdown) return;
      file.stat.mtime++;
      file.stat.size = next.length;
      emit("modify", file);
      await controls.afterFrontmatter?.();
    },
    async renameFile(file, path) {
      const { path: previous } = file;
      await vault.rename(file, path);
      await controls.beforeRenameLinks?.();
      if (controls.renameLinkFailure) throw new Error("Link update rejected");
      if (controls.updateLinksAfterRename) {
        const originalLink = previous.slice(0, -3);
        const nextLink = path.slice(0, -3);
        const shortLink = originalLink.slice(originalLink.lastIndexOf("/") + 1);
        controls.markdown = controls.markdown
          .replaceAll(originalLink, nextLink)
          .replaceAll(`[[${shortLink}]]`, `[[${nextLink}]]`);
        emit("modify", source);
      }
    },
  };
  const app = { workspace, vault, metadataCache, fileManager };
  const plugin = new module.exports.default(app);
  await plugin.onload?.();

  return {
    controls,
    taskAttachment,
    views,
    leaves,
    mounts,
    notices,
    listeners,
    openedNotes,
    writes,
    trashed,
    renames,
    secondNote,
    createdNotes,
    note,
    replacementNote,
    projectNote,
    renamedSource,
    workspace,
    ribbonClick,
    emitModify,
    emitCreate,
    emitDelete,
    emitIndexed,
    get activeLeaf() {
      return activeLeaf;
    },
  };
}
