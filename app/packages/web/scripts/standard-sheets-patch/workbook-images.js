/* The bundled editor has a synchronous component-relay presave callback.
 * Kendo keeps drawing geometry in toJSON() and image files in the workbook.
 * Capture both while this note is active, encoding each file only once. */
;(function () {
  'use strict'

  const encodedFiles = new WeakMap()
  const edits = new WeakMap()
  const drawingStates = new WeakMap()
  const drawingEdits = new WeakSet()

  function encodeFile(file) {
    let result = encodedFiles.get(file)
    if (!result) {
      result = new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.onabort = () => reject(new Error('Image read interrupted'))
        reader.readAsDataURL(file)
      }).catch((error) => {
        encodedFiles.delete(file)
        throw error
      })
      encodedFiles.set(file, result)
    }
    return result
  }

  function snapshot(editor) {
    const widget = editor.getSpreadsheet()
    const json = editor.getJSON()
    const workbook = widget._workbook
    const images = new Set(json.sheets.flatMap((sheet) => (sheet.drawings || []).map((drawing) => drawing.image)))
    if (!images.size) {
      return json
    }

    json.images = Object.create(null)
    const pending = []
    for (const id of images) {
      const image = workbook._images[id]
      // Legacy notes may already contain dangling drawing references. Preserve
      // those notes for editing even when the original bytes are unavailable.
      if (!image) {
        continue
      }
      if (image.blob) {
        json.images[id] = undefined
        pending.push(
          encodeFile(image.blob).then((data) => {
            json.images[id] = data
          }),
        )
      } else {
        json.images[id] = image.url
      }
    }
    return pending.length ? Promise.all(pending).then(() => json) : json
  }

  function readSnapshot(editor, commit) {
    const result = snapshot(editor)
    if (result instanceof Promise) {
      result.then(commit).catch(() => {
        window.alert(
          window.srnSheetsImageSaveError || 'The spreadsheet image could not be saved. Please try inserting it again.',
        )
      })
    } else {
      commit(result)
    }
  }

  function contentSnapshot({ activeSheet: _activeSheet, sheets, ...workbook }) {
    return JSON.stringify({
      ...workbook,
      sheets: sheets.map(({ activeCell: _activeCell, selection: _selection, ...sheet }) => sheet),
    })
  }

  function flush(editor) {
    const state = edits.get(editor)
    if (!state.pending) return
    clearTimeout(state.timer)
    const { note, version, baseline } = state.pending
    state.pending = undefined
    readSnapshot(editor, (json) => {
      const commit = (previous) => {
        if (state.revisions.get(note.uuid) !== version) {
          return
        }
        state.revisions.delete(note.uuid)
        const content = contentSnapshot(json)
        if (content === previous) {
          return
        }
        baseline.content = content
        note.content.preview_html = null
        note.content.preview_plain = 'Created with Secure Spreadsheets'
        note.content.text = JSON.stringify(json)
        editor.componentRelay.saveItem(note, undefined, true)
      }
      if (baseline.content instanceof Promise) {
        void baseline.content.then(commit)
      } else {
        commit(baseline.content)
      }
    })
  }

  function resize(editor) {
    const widget = editor.getSpreadsheet()
    const workbook = widget._workbook
    readSnapshot(editor, (json) => {
      if (widget._workbook !== workbook) {
        return
      }
      // Edits can arrive while a new image is being encoded. Take fresh cell
      // values, geometry and dimensions before rebuilding the widget.
      const current = editor.getJSON()
      const needed = current.sheets.flatMap((sheet) => (sheet.drawings || []).map((drawing) => drawing.image))
      if (needed.some((id) => workbook._images[id] && !json.images?.[id])) {
        resize(editor)
        return
      }
      current.images = json.images
      widget.fromJSON(current)
      editor.onChange()
    })
  }

  // Kendo emits layout changes for insert, move, resize, delete and undo.
  // Its public cell change event omits these. Compare geometry only so view
  // repaints never schedule a note save or re-encode a file.
  const widget = window.kendo.ui.Spreadsheet.fn
  const bookPrototype = window.kendo.spreadsheet.Workbook.fn
  const imageUrl = bookPrototype.imageUrl
  bookPrototype.imageUrl = function (id) {
    // Older versions saved the drawing position without its bytes. Let users
    // reopen those sheets, edit their cells, or replace the missing image.
    return this._images[id] ? imageUrl.call(this, id) : ''
  }
  const fromJSON = widget.fromJSON
  const workbookChange = widget._workbookChange
  const drawingState = (book) => JSON.stringify(book.sheets().map((sheet) => sheet._drawings))
  widget.fromJSON = function (json) {
    const result = fromJSON.call(this, json)
    const book = this._workbook
    // Kendo normally derives the next image ID from the embedded bytes.
    // Reserve dangling legacy IDs too, so adding a new photo cannot also
    // fill an unrelated old drawing with the new photo.
    for (const sheet of book.sheets()) {
      for (const drawing of sheet._drawings) {
        const id = Number(drawing.image)
        if (Number.isSafeInteger(id) && id > book._imgID && id < Number.MAX_SAFE_INTEGER) book._imgID = id
      }
    }
    drawingStates.set(book, drawingState(book))
    return result
  }
  widget._workbookChange = function (event) {
    workbookChange.call(this, event)
    if (event.layout) {
      const book = this._workbook
      const current = drawingState(book)
      const previous = drawingStates.get(book)
      drawingStates.set(book, current)
      if (previous !== current && (previous !== undefined || book.sheets().some((sheet) => sheet._drawings.length))) {
        drawingEdits.add(this)
        try {
          this.trigger('change', {})
        } finally {
          drawingEdits.delete(this)
        }
      }
    }
  }

  window.srnSpreadsheetImages = {
    install(editor) {
      const state = { revisions: new Map() }
      edits.set(editor, state)
      const reload = editor.reloadSpreadsheetContent.bind(editor)
      editor.reloadSpreadsheetContent = function () {
        if (!this.note || !this.getSpreadsheet()) return
        // Capture the outgoing workbook before the relay replaces it. A
        // same-note refresh supersedes any pending local snapshot.
        if (state.pending && state.pending.note.uuid !== this.note.uuid) {
          flush(this)
        } else {
          clearTimeout(state.timer)
          state.pending = undefined
        }
        state.revisions.delete(this.note.uuid)
        state.baseline = undefined
        if (this.note.content.text === '') {
          this.getSpreadsheet().fromJSON({ sheets: [{}] })
        } else {
          reload()
        }
        // Compare with the loaded widget's normalized output. Kendo fills in defaults
        // for older workbooks and includes the user's current selection in toJSON().
        const loaded = snapshot(this)
        state.baseline = {
          content:
            loaded instanceof Promise ? loaded.then(contentSnapshot).catch(() => undefined) : contentSnapshot(loaded),
        }
      }
      editor.saveSpreadsheet = () => {
        const note = editor.note
        if (!note || !state.baseline) return
        const version = {}
        state.revisions.set(note.uuid, version)
        state.pending = { note, version, baseline: state.baseline }
        clearTimeout(state.timer)
        // Preserve the relay's normal 250ms typing debounce. Drawings are
        // discrete gestures and start their file read immediately.
        if (drawingEdits.has(editor.getSpreadsheet())) {
          flush(editor)
        } else {
          state.timer = setTimeout(() => flush(editor), 250)
        }
      }
      window.addEventListener('pagehide', () => flush(editor))
    },
    resize,
  }
})()
