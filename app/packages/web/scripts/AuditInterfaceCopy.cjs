const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const sourceRoot = path.resolve(__dirname, '../src/javascripts')
const target = path.resolve(process.argv[2] ?? sourceRoot)
const labelAttributes = new Set([
  'alt',
  'aria-description',
  'aria-label',
  'ariaLabel',
  'a11yLabel',
  'description',
  'label',
  'placeholder',
  'title',
  'tooltip',
  'tooltipText',
])
const dialogAttributes = new Set(['cancelButtonText', 'confirmButtonText', 'message', 'text', 'title'])
const objectCopyCalls = new Set(['addToast', 'alertDialog', 'confirmDialog'])

function inspect(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const results = []

  function report(node, kind, value) {
    const text = value.trim().replace(/\s+/g, ' ')
    if (/\p{L}{2}/u.test(text)) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      results.push({ line: line + 1, kind, text })
    }
  }

  function inspectExpression(expression, kind) {
    if (ts.isStringLiteralLike(expression)) {
      report(expression, kind, expression.text)
    } else if (ts.isTemplateExpression(expression)) {
      const text = expression.head.text + expression.templateSpans.map((span) => '{{…}}' + span.literal.text).join('')
      report(expression, kind, text)
    } else if (ts.isParenthesizedExpression(expression)) {
      inspectExpression(expression.expression, kind)
    } else if (ts.isConditionalExpression(expression)) {
      inspectExpression(expression.whenTrue, kind)
      inspectExpression(expression.whenFalse, kind)
    } else if (
      ts.isBinaryExpression(expression) &&
      [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
        expression.operatorToken.kind,
      )
    ) {
      inspectExpression(expression.right, kind)
    }
  }

  function inspectCall(node) {
    const call = node.expression.getText(source)
    const argument = node.arguments[0]
    if (!argument) {
      return
    }

    if (objectCopyCalls.has(call) && ts.isObjectLiteralExpression(argument)) {
      for (const property of argument.properties) {
        if (ts.isPropertyAssignment(property) && dialogAttributes.has(property.name.getText(source))) {
          inspectExpression(property.initializer, call + '.' + property.name.getText(source))
        }
      }
    } else if (call === 'window.alert' || call === 'window.confirm' || call === 'window.prompt') {
      inspectExpression(argument, call)
    }
  }

  function visit(node) {
    if (ts.isJsxText(node)) {
      report(node, 'text', node.text)
    } else if (ts.isJsxAttribute(node) && node.initializer) {
      const name = node.name.getText(source)
      const component = node.parent.parent.tagName.getText(source)
      if (labelAttributes.has(name) || (name === 'name' && component === 'ToolbarButton')) {
        const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer
        if (value) {
          inspectExpression(value, name)
        }
      }
    } else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent) && node.expression) {
      inspectExpression(node.expression, 'text')
    } else if (ts.isCallExpression(node)) {
      inspectCall(node)
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  if (results.length) {
    return { file: path.relative(sourceRoot, file).split(path.sep).join('/'), candidates: results }
  }
}

function walk(entry) {
  if (fs.statSync(entry).isDirectory()) {
    return fs.readdirSync(entry).flatMap((name) => walk(path.join(entry, name)))
  }
  if (/\.tsx?$/.test(entry) && !/\.(?:spec|test|stories|d)\.tsx?$/.test(entry)) {
    const result = inspect(entry)
    return result ? [result] : []
  }
  return []
}

// Candidates include proper names and technical labels that may be kept verbatim.
const files = walk(target).sort((a, b) => b.candidates.length - a.candidates.length || a.file.localeCompare(b.file))
const candidateCount = files.reduce((total, file) => total + file.candidates.length, 0)
process.stdout.write(JSON.stringify({ candidateCount, files }, null, 2) + '\n')
