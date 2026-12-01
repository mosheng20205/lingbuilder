import { isLingCppCommentLine, LING_CPP_KEYWORDS, LING_CPP_LOGICAL_OPERATOR_NAMES, LING_CPP_TYPES, normalizeIdentifier, parseLingCpp } from './parser';
import { formatBuiltinConstantDisplayValue, getBuiltinLingCppConstants, LING_CPP_BUILTIN_CONSTANTS } from './builtinConstants';
import { isProAccessActive, isProOnlyModuleManifest, PRO_COMMAND_DIAGNOSTIC_ID_PREFIX, type ProCommandAuthorizationState } from './proCommandAccess';
import { collectLingCppStringLiteralRegions } from './stringLiteralRegions';
import { splitEplBinaryExpression } from '../windowDesigner/eplToCppRules';
import { collectLingCppTextBlockOpaqueLines, scanLingCppTextBlockRanges } from './textBlock';
import { splitLingCppLineComment } from './beginnerSyntaxPresentation';
import { collectInlineCppLines, collectInlineCppReplacementHints, isInlineCppLineExempt } from './inlineCppKnowledge';
import { LIST_VIEW_ADVANCED_API } from '../modules/listViewApiCatalog';
import { DATA_GRID_API } from '../modules/dataGridApiCatalog';
import {
  createLingCppCatalogItem,
  dedupeLingCppCompletionItems,
  getEnabledLingCppModuleContributions,
  getLingCppCompletionCatalog as getCatalogCompletionItems,
  getLingCppModuleCompletionItems,
  rankLingCppCompletionItems
} from './completionCatalog';
import {
  LingCppAstNode,
  LingCppClass,
  LingCppConstant,
  LingCppCompletionCatalogItem,
  LingCppCompletionContext,
  LingCppCompletionContextKind,
  LingCppCompletionItem,
  LingCppDesignerBindingHint,
  LingCppDiagnostic,
  LingCppDocumentSymbol,
  LingCppEventBlockHighlight,
  LingCppFoldingRange,
  LingCppGlobalVariable,
  LingCppInlineHint,
  LingCppMethod,
  LingCppProblem,
  LingCppProgram,
  LingCppProjectGlobalContext,
  LingCppProjectFunctionContext,
  LingCppProjectTypeContext,
  LingCppQuickAction,
  LingCppHover,
  LingCppParseResult,
  LingCppReadableActionSummary,
  LingCppReadableBlock,
  LingCppReadableBlockKind,
  LingCppReadingMode,
  LingCppLanguageContext,
  LingCppStructuredReadingRow,
  LingCppStatement,
  LingCppLocalVariable,
  ReadableEventName,
  LingCppStructureNode
} from './types';
import { applyLingCppAstEdit } from './astEditService';
import { LingClockResource, LingDesignerResource, LingFileDialogResource, LingMenuResource, LingPropertySheetResource, LingWindowModel, LingWindowProject } from '../windowDesigner/types';
import { LingCppModuleContext, ModuleCommandBinding, type InstalledModule } from '../modules/types';
import { CORE_RUNTIME_CALL_NAMES } from './coreRuntimeCallNames';
import { NEW_EMOJI_WIN32_BASIC_COMMANDS } from '../windowDesigner/uiBackendCommandContract';
import { THREADING_LEGACY_COMMANDS } from '../modules/threadingModule';
import {
  formatWindowEventParameters,
  getWindowEventDefinition,
  getWindowEventHandlerName,
  WINDOW_EVENT_DEFINITIONS
} from '../windowDesigner/windowEventRegistry';
import { getConventionalControlEventBindings, getWin32ControlDefinition } from '../windowDesigner/win32ControlRegistry';
import { areLingCppTypesCompatible, inferLingCppExpressionType, lingCppTypeCategory, normalizeLingCppValueType, type LingCppModuleTypeCategories } from './expressionTypeService';
import { getLingCppParameterElementType, isLingCppArrayParameterType } from './parameterTypeService';
import { parseLingCppControlFlowLine } from './controlFlow';
import { LING_CPP_LANGUAGE_STATEMENT_CALL_NAMES, parseLingCppAssignmentTarget, parseLingCppConsecutiveAssignmentStatement, type LingCppConsecutiveAssignmentStatement } from './consecutiveAssignment';
import { getProjectGlobalDiagnostics, isProjectGlobalsFilePath, projectSymbolTypes } from './projectGlobalService';
import { getProjectDataTypeDiagnostics, getProjectDataTypeNames, resolveProjectFieldPathType } from './projectDataTypeService';
import { createEffectiveLingCppTypeContext, getEnabledModuleStructuredTypeDiagnostics } from '../modules/modulePublicTypeService';
import { findModuleConstantOwner, getEnabledModuleConstantDiagnostics, getModuleConstants } from '../modules/moduleConstantService';
import { getFunctionLibraryCompletionItems, getFunctionLibraryDiagnostics } from './functionLibraryService';
import {
  getLingCppControlReferenceAtPosition,
  getLingCppControlReferenceCompletion,
  getLingCppControlReferenceDiagnostics,
  getLingCppControlSymbols
} from './controlReferenceService';
import {
  formatModuleDesignerEventParameters,
  getModuleDesignerEventParameterType,
  getModuleDesignerEvents,
  resolveModuleDesignerEvent
} from '../modules/moduleDesignerEventService';
import { getLingCppRuntimeControlTypeNames } from './runtimeControlTypeService';

const KEYWORD = {
  package: '包',
  use: '使用',
  class: '类',
  functionLibrary: '功能库',
  public: '公开',
  private: '私有',
  protected: '保护',
  constructor: '构造',
  destructor: '析构',
  event: '事件',
  if: '如果',
  ifEnd: '如果结束',
  loop: '循环',
  loopEnd: '循环结束',
  classEnd: '结束类',
  functionLibraryEnd: '结束功能库'
};

const METHOD_KEYWORDS = [KEYWORD.constructor, KEYWORD.destructor, KEYWORD.event, ...LING_CPP_TYPES];
const ACCESS_KEYWORDS = [KEYWORD.public, KEYWORD.private, KEYWORD.protected];

export function getLingCppSymbols(source: string): LingCppDocumentSymbol[] {
  const parsed = parseLingCpp(source);
  const lines = splitLines(source);
  const classEnds = findClassEndLines(lines);
  const methodEnds = findMethodEndLines(lines);
  const symbols: LingCppDocumentSymbol[] = [];

  if (parsed.program.packageName) {
    const packageLine = findFirstKeywordLine(lines, KEYWORD.package) || 1;
    symbols.push({
      name: parsed.program.packageName,
      kind: 'package',
      line: packageLine,
      endLine: packageLine
    });
  }

  parsed.program.uses.forEach(useName => {
    const useLine = findLineContaining(lines, KEYWORD.use, useName);
    symbols.push({
      name: useName,
      kind: 'use',
      line: useLine,
      endLine: useLine
    });
  });

  parsed.program.globals.forEach(global => symbols.push({
    name: global.name,
    detail: global.type,
    kind: 'global',
    line: global.line,
    endLine: global.line
  }));

  parsed.program.dataTypes.forEach(dataType => symbols.push({
    name: dataType.name,
    detail: '项目自定义数据类型',
    kind: 'data-type',
    line: dataType.line,
    endLine: dataType.endLine || dataType.line,
    children: dataType.fields.map(field => ({
      name: field.name,
      detail: `${field.type}${field.isArray ? '[]' : ''}`,
      kind: 'data-field',
      line: field.line,
      endLine: field.line
    }))
  }));

  parsed.program.functionLibraries.forEach(library => symbols.push({
    name: library.name,
    detail: '项目功能库',
    kind: 'function-library',
    line: library.line,
    endLine: library.endLine || library.line,
    children: library.methods.map(method => ({
      name: method.name,
      detail: `${method.access} · ${method.returnType}`,
      kind: 'method',
      line: method.line,
      endLine: method.endLine || method.line
    }))
  }));

  parsed.program.classes.forEach(cls => {
    const classSymbol: LingCppDocumentSymbol = {
      name: cls.name,
      detail: cls.baseClass,
      kind: 'class',
      line: cls.line,
      endLine: classEnds.get(cls.line) || cls.endLine || cls.line,
      children: []
    };

    cls.members.forEach(member => {
      classSymbol.children?.push({
        name: member.name,
        detail: member.type,
        kind: 'member',
        line: member.line,
        endLine: member.line
      });
    });

    cls.methods.forEach(method => {
      classSymbol.children?.push({
        name: method.name,
        detail: method.returnType,
        kind: method.kind,
        line: method.line,
        endLine: methodEnds.get(method.line) || method.endLine || method.line
      });
    });

    symbols.push(classSymbol);
  });
  return symbols;
}

export function getLingCppFoldingRanges(source: string): LingCppFoldingRange[] {
  const lines = splitLines(source);
  const ranges: LingCppFoldingRange[] = [];
  const classStack: number[] = [];
  const functionLibraryStack: number[] = [];
  const controlStack: Array<{ family: string; line: number }> = [];
  let activeMethodLine: number | null = null;

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();

    if (activeMethodLine && (isMethodStart(trimmed) || isAccessLine(trimmed) || isClassEnd(trimmed) || isFunctionLibraryEnd(trimmed))) {
      addRange(ranges, activeMethodLine, lineNumber - 1);
      activeMethodLine = null;
    }

    if (isClassStart(trimmed)) {
      classStack.push(lineNumber);
      return;
    }

    if (isClassEnd(trimmed)) {
      const startLine = classStack.pop();
      if (startLine) addRange(ranges, startLine, lineNumber);
      return;
    }

    if (isFunctionLibraryStart(trimmed)) {
      functionLibraryStack.push(lineNumber);
      return;
    }

    if (isFunctionLibraryEnd(trimmed)) {
      const startLine = functionLibraryStack.pop();
      if (startLine) addRange(ranges, startLine, lineNumber);
      return;
    }

    if (isMethodStart(trimmed)) {
      activeMethodLine = lineNumber;
      return;
    }

    const control = parseLingCppControlFlowLine(trimmed);
    if (control?.family && control.role === 'start') {
      controlStack.push({ family: control.family, line: lineNumber });
      return;
    }

    if (control?.family && control.role === 'end') {
      let stackIndex = -1;
      for (let index = controlStack.length - 1; index >= 0; index -= 1) {
        if (controlStack[index]?.family === control.family) {
          stackIndex = index;
          break;
        }
      }
      if (stackIndex >= 0) {
        const [start] = controlStack.splice(stackIndex, 1);
        if (start) addRange(ranges, start.line, lineNumber);
      }
    }
  });

  if (activeMethodLine) addRange(ranges, activeMethodLine, lines.length);
  getSemanticFoldingRanges(source).forEach(range => addRange(ranges, range.startLine, range.endLine));
  return dedupeFoldingRanges(ranges);
}

export interface LingCppSemanticDiagnosticOptions {
  /** 无设计器上下文时跳过依赖设计器符号的控件引用诊断（见 controlReferenceService 同名选项）。 */
  suppressDesignerControlDiagnostics?: boolean;
  /**
   * 未知命令准入：对调用名做「启用模块命令 ∪ 生成器运行时符号 ∪ 本类子程序」白名单校验，
   * 未知名报 error（经生成器 blockingDiagnostics 阻断构建）。仅生成/构建/诊断工具链路开启；
   * 编辑器路径暂不开启——编辑器模块上下文尚未统一并入项目 DLL 虚拟模块，会误报。
   */
  enableUnknownCommandAdmission?: boolean;
  /**
   * Pro 命令授权状态（来自登录会话 /v1/me 的 pro 字段）。缺省按未知处理：fail-closed
   * 视为未授权，但只报 warning（编辑器不打断输入）。构建链路必须显式传入。
   */
  proCommandAuthorization?: ProCommandAuthorizationState | null;
  /** 构建链路置真：未授权 Pro 命令报 error（经生成器 blockingDiagnostics 阻断构建）。 */
  proCommandEnforce?: boolean;
}

export function getLingCppSemanticDiagnostics(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  moduleContext?: LingCppModuleContext,
  projectGlobals?: LingCppProjectGlobalContext,
  projectTypes?: LingCppProjectTypeContext,
  projectFunctions?: LingCppProjectFunctionContext,
  options?: LingCppSemanticDiagnosticOptions
): LingCppDiagnostic[] {
  const parsed = parseLingCpp(source);
  // 类名集合与解析结果同源共享：控件符号与设计器窗口选择都不得再次全文解析。
  const sourceClassNames = new Set(parsed.program.classes.map(cls => normalizeIdentifier(cls.name)));
  const effectiveTypes = createEffectiveLingCppTypeContext(projectTypes, moduleContext);
  const diagnostics = [...parsed.diagnostics, ...getBlockDiagnostics(source)];
  diagnostics.push(...getProjectGlobalDiagnostics(source, filePath, moduleContext, getProjectDataTypeNames(effectiveTypes)));
  diagnostics.push(...getProjectDataTypeDiagnostics(source, filePath, moduleContext, parsed.program.classes.map(cls => cls.name)));
  getEnabledModuleStructuredTypeDiagnostics(moduleContext).forEach(message => diagnostics.push(createDiagnostic(
    'error', 1, '', message, '请禁用其中一个冲突模块，或让模块作者修改公开类型名称。'
  )));
  getEnabledModuleConstantDiagnostics(moduleContext).forEach(message => diagnostics.push(createDiagnostic(
    'error', 1, '', message, '请禁用其中一个冲突模块，或让模块作者为常量名加模块前缀。'
  )));
  diagnostics.push(...getModuleUsageDiagnostics(source, moduleContext));
  diagnostics.push(...getModuleHandlerDiagnostics(source, parsed.program, moduleContext));
  diagnostics.push(...getModuleRawParameterDiagnostics(source, moduleContext));
  diagnostics.push(...getLingCppControlReferenceDiagnostics(source, designerProject, moduleContext, filePath,
    options?.suppressDesignerControlDiagnostics ? { skipUnresolvedDesignerReferences: true } : undefined));
  const effectiveConstants = isProjectGlobalsFilePath(filePath) ? parsed.program.constants : (projectGlobals?.constants || []);
  const effectiveGlobals = isProjectGlobalsFilePath(filePath) ? parsed.program.globals : (projectGlobals?.globals || []);
  diagnostics.push(...getConstantReferenceDiagnostics(source, effectiveConstants, moduleContext));
  diagnostics.push(...getThreadingDiagnostics(source, parsed.program, moduleContext, effectiveGlobals, effectiveTypes));
  diagnostics.push(...getCronDiagnostics(source, parsed.program, moduleContext, effectiveGlobals));
  diagnostics.push(...getArrayCommandDiagnostics(parsed.program, moduleContext, effectiveGlobals, effectiveTypes));
  diagnostics.push(...getModuleCommandArgumentTypeDiagnostics(parsed.program, moduleContext, effectiveConstants, effectiveGlobals, effectiveTypes, splitLines(source)));
  diagnostics.push(...getLossyImplicitConversionDiagnostics(parsed.program, moduleContext, effectiveConstants, effectiveGlobals, effectiveTypes, splitLines(source)));
  diagnostics.push(...getModuleProCommandDiagnostics(parsed.program, moduleContext, splitLines(source), options));
  diagnostics.push(...getUnknownCommandDiagnostics(parsed.program, moduleContext, projectFunctions, splitLines(source), options));
  diagnostics.push(...getUnterminatedStringLiteralDiagnostics(parsed));
  diagnostics.push(...getCurlyQuoteConcatDiagnostics(parsed));
  diagnostics.push(...getVariableDiagnostics([
    ...parsed.program.classes,
    ...parsed.program.functionLibraries.map(library => ({ name: library.name, line: library.line, endLine: library.endLine, members: [], methods: library.methods }))
  ], moduleContext, effectiveConstants, effectiveGlobals, effectiveTypes,
    new Set(getLingCppControlSymbols(designerProject, source, filePath, 'currentWindow', moduleContext, sourceClassNames)
      .map(symbol => normalizeIdentifier(symbol.name)))));
  diagnostics.push(...getRuntimeControlDeclarationDiagnostics(
    parsed.program,
    moduleContext,
    [...parsed.program.constants, ...effectiveConstants],
    [...parsed.program.globals, ...effectiveGlobals]
  ));
  diagnostics.push(...getUnknownDeclaredTypeDiagnostics(parsed.program, moduleContext, effectiveTypes));
  const functionLibraryDiagnostics = getFunctionLibraryDiagnostics(source, filePath, projectFunctions);
  diagnostics.push(...functionLibraryDiagnostics.filter(diagnostic => !isDesignerControlMethodDiagnostic(diagnostic, source, designerProject, filePath)));

  if (designerProject) {
    getLingCppDesignerBindings(source, designerProject, filePath, moduleContext).forEach(hint => {
      if (hint.status === 'bound' || hint.status === 'missing-source') return;
      diagnostics.push({
        id: `lingcpp-designer-${hint.status}-${hint.handlerName}-${hint.line}`,
        line: hint.line,
        level: 'warning',
        message: hint.message,
        codeSnippet: hint.handlerName,
        suggestion: hint.suggestion
      });
    });

    const currentWindows = selectDesignerWindows(designerProject, source, filePath, sourceClassNames);
    diagnostics.push(...getModuleDesignerEventDiagnostics(parsed.program, currentWindows, moduleContext));
    const windowEventByHandler = new Map<string, string>();
    currentWindows.forEach(window => {
      Object.entries(window.events || {}).forEach(([eventName, handler]) => {
        if (handler.trim()) windowEventByHandler.set(normalizeIdentifier(handler), eventName);
      });
      windowEventByHandler.set(
        normalizeIdentifier(getWindowEventHandlerName(window.className, 'Loaded')),
        'Loaded'
      );
      windowEventByHandler.set(normalizeIdentifier(`${window.className}_创建完毕`), 'Loaded');
    });
    const windowHandlers = new Set(windowEventByHandler.keys());
    parsed.program.classes.flatMap(cls => cls.methods).forEach(method => {
      if (method.kind !== 'event' || !windowHandlers.has(normalizeIdentifier(method.name))) return;
      const eventName = windowEventByHandler.get(normalizeIdentifier(method.name)) || '';
      const definition = getWindowEventDefinition(eventName);
      if (!definition) return;
      const expectedParameters = definition.parameters || [];
      const actualParameters = method.parameters;
      const matchesExpected = actualParameters.length === expectedParameters.length
        && expectedParameters.every((expected, index) => normalizeWindowEventType(expected.type) === normalizeWindowEventType(actualParameters[index]?.type || ''));
      // Parameterized events accept an empty legacy handler so existing projects can migrate incrementally.
      if (actualParameters.length === 0 && expectedParameters.length > 0) return;
      if (matchesExpected) return;
      const expectedSignature = expectedParameters.length
        ? `事件 ${method.name}(${formatWindowEventParameters(eventName)})`
        : `事件 ${method.name}()`;
      diagnostics.push({
        id: `lingcpp-window-event-parameters-${method.name}-${method.line}`,
        line: method.line,
        level: 'error',
        message: `窗口事件 ${method.name} 的参数与 ${eventNameLabel(eventName)} 事件契约不匹配。`,
        codeSnippet: method.name,
        suggestion: `请改为 ${expectedSignature}；旧的无参数处理器仍可继续使用“窗口_取事件…”上下文命令。`
      });
    });
  }

  diagnostics.push(...getInlineCppReplacementDiagnostics(source));

  return dedupeDiagnostics(diagnostics);
}

/**
 * 内嵌 C++ 替代建议诊断（2026-09-27 批②）：@ 行调用了已有中文命令覆盖的 Win32 API / C 函数时给
 * warning 级提示，永不阻断构建（同 codeOrganization 处方口径）。豁免行（// 允许:）不再提示。
 * 知识表唯一来源 inlineCppKnowledge.ts；编辑器波浪线与 MCP lingcpp.diagnostics 同源。
 */
export function getInlineCppReplacementDiagnostics(source: string): LingCppDiagnostic[] {
  const lines = collectInlineCppLines(source);
  if (lines.length === 0) return [];
  const diagnostics: LingCppDiagnostic[] = [];
  const matched = new Map<string, { api: string; commands: readonly string[]; moduleId?: string; note?: string; lines: number[]; hidden: number }>();
  for (const line of lines) {
    if (isInlineCppLineExempt(line.text)) continue;
    for (const hint of collectInlineCppReplacementHints(line.text)) {
      const existing = matched.get(hint.api);
      if (existing) {
        if (existing.lines.length < 5) existing.lines.push(line.line);
        else existing.hidden += 1;
        continue;
      }
      matched.set(hint.api, {
        api: hint.api,
        commands: hint.commands,
        ...(hint.moduleId ? { moduleId: hint.moduleId } : {}),
        ...(hint.note ? { note: hint.note } : {}),
        lines: [line.line],
        hidden: 0
      });
    }
  }
  let index = 0;
  for (const entry of matched.values()) {
    const lineLabel = entry.lines.join('、') + (entry.hidden > 0 ? ` 等 ${entry.lines.length + entry.hidden} 处` : '');
    const commandText = entry.commands.length > 0 ? entry.commands.join(' / ') : '';
    const moduleText = entry.moduleId ? `（模块 ${entry.moduleId}）` : '';
    diagnostics.push({
      id: `lingcpp-inline-cpp-replaceable-${index}`,
      line: entry.lines[0] ?? 1,
      level: 'warning',
      message: `第 ${lineLabel} 行的内嵌 C++ 用到了 ${entry.api}${moduleText}${commandText ? `，已有中文命令：${commandText}` : ''}${entry.note ? `。${entry.note}` : ''}。`,
      codeSnippet: '',
      suggestion: '请改用中文命令把这一段 @ 内嵌 C++ 重写掉（完整对照见 docs/modules/内嵌C++替代对照表.md 或规则手册外部 AI 节）；确实没有替代命令时，可在该行行尾加“// 允许: 原因”显式豁免。'
    });
    index += 1;
  }
  return diagnostics;
}

/**
 * 字符串字面量完整性检查：未闭合的 `"` / `“` / `'` 会让 C++ 生成器把残缺字面量
 * 原样透传或吞掉后续代码。区间扫描复用 stringLiteralRegions 公共工具（`\"` 转义与
 * 连续反斜杠奇偶都正确处理）；多行文本块（endLine）与 `@` 内嵌 C++ 行整体跳过。
 */function getUnterminatedStringLiteralDiagnostics(parsed: LingCppParseResult): LingCppDiagnostic[] {
  const diagnostics: LingCppDiagnostic[] = [];
  const methods: LingCppMethod[] = [
    ...parsed.program.classes.flatMap(cls => cls.methods),
    ...parsed.program.functionLibraries.flatMap(library => library.methods)
  ];
  methods.forEach(method => {
    (method.statements || []).forEach(statement => {
      const trimmed = statement.text.trim();
      if (!trimmed || isLingCppCommentLine(statement.text) || statement.endLine) return;
      if (trimmed.startsWith('@')) return;
      const unterminated = collectLingCppStringLiteralRegions(statement.text, { recognizeSingleQuotes: true })
        .find(region => !region.closed);
      if (!unterminated) return;
      const quoteLabel = unterminated.quote === "'" ? '单引号' : unterminated.quote === '“' ? '中文引号“' : '双引号';
      diagnostics.push({
        id: `lingcpp-string-unterminated-${statement.line}`,
        line: statement.line,
        range: {
          startLine: statement.line,
          startColumn: statement.indent.length + unterminated.start + 1,
          endLine: statement.line,
          endColumn: statement.indent.length + statement.text.length + 1
        },
        level: 'error',
        message: `字符串字面量缺少收尾引号（${quoteLabel}未闭合），无法生成正确的 C++。`,
        codeSnippet: trimmed,
        suggestion: '请在该行字符串末尾补上收尾引号；若要在字符串里包含引号本身，请写成 \\" 转义。'
      });
    });
  });
  return diagnostics;
}

/**
 * 中文弯引号拼接预警（2026-10-16）：拼接表达式以中文引号“开头、以”结尾时，C++ 生成器的
 * 中文引号单字面量捷径（translateLingCppExpression / translateModuleCallArguments）会把整段
 * （含 + 变量 +）吞成一个字面量，运行期原样显示、变量不生效——客户「标签不显示输入的名字」
 * 实测根因。这里按生成器同一条判定（首尾弯引号 + 存在字符串外的顶层运算符）给 warning 提醒
 * 改用英文直引号，永不阻断构建；生成行为的根治另行排期（见 docs/FUTURE_OPTIMIZATIONS.md）。
 */
export function getCurlyQuoteConcatDiagnostics(parsed: LingCppParseResult): LingCppDiagnostic[] {
  const diagnostics: LingCppDiagnostic[] = [];
  const methods: LingCppMethod[] = [
    ...parsed.program.classes.flatMap(cls => cls.methods),
    ...parsed.program.functionLibraries.flatMap(library => library.methods)
  ];
  const isSwallowedCurlyConcat = (expression: string): boolean => {
    const trimmed = expression.trim();
    if (!/^“[\s\S]*”$/u.test(trimmed)) return false;
    return splitEplBinaryExpression(trimmed) !== undefined;
  };
  methods.forEach(method => {
    const candidates: Array<{ line: number; text: string; range?: LingCppDiagnostic['range'] }> = [];
    (method.statements || []).forEach(statement => {
      const trimmedText = statement.text.trim();
      if (!trimmedText || isLingCppCommentLine(statement.text) || statement.endLine) return;
      if (trimmedText.startsWith('@')) return;
      const statementRange: LingCppDiagnostic['range'] = {
        startLine: statement.line,
        startColumn: statement.indent.length + 1,
        endLine: statement.line,
        endColumn: statement.indent.length + statement.text.length + 1
      };
      collectLineInvocations(statement.text).forEach(invocation => {
        invocation.args.forEach(argument => candidates.push({ line: statement.line, text: argument, range: statementRange }));
      });
      // 赋值右侧（普通/成员/数组元素目标）与返回值：与命令实参走同一个表达式翻译入口，同病同报。
      const assignment = trimmedText.match(/^[\p{L}_][\p{L}\p{N}_]*(?:\s*\.\s*[\p{L}_][\p{L}\p{N}_]*)*(?:\[[^\[\]]+\])?\s*[=＝](?!=)\s*(.+?)\s*;?$/u);
      if (assignment?.[1]) candidates.push({ line: statement.line, text: assignment[1], range: statementRange });
      const returnValue = trimmedText.match(/^返回\s*[（(]\s*(.*?)\s*[）)]\s*;?$/u) || trimmedText.match(/^返回\s+(.+?)\s*;?$/u);
      if (returnValue?.[1]) candidates.push({ line: statement.line, text: returnValue[1], range: statementRange });
    });
    (method.locals || []).forEach(local => {
      if (local.initialValue && !local.initialValue.trim().startsWith('@')) {
        candidates.push({ line: local.line, text: local.initialValue });
      }
    });
    candidates.forEach(candidate => {
      if (!isSwallowedCurlyConcat(candidate.text)) return;
      diagnostics.push({
        id: `lingcpp-curly-quote-concat-${candidate.line}`,
        line: candidate.line,
        ...(candidate.range ? { range: candidate.range } : {}),
        level: 'warning',
        message: '字符串拼接的首尾用了中文引号“ ”，这一段会被当成一整句文字原样显示，中间的变量不会生效。',
        codeSnippet: candidate.text.trim(),
        suggestion: '请把这一段的中文引号“ ”改成英文直引号 " "，例如把 “你好,” + 名字 + “! 欢迎来到灵码” 改成 "你好," + 名字 + "! 欢迎来到灵码"。'
      });
    });
  });
  return diagnostics;
}

export function buildLingCppLanguageContext(
  source: string,
  designerProject?: LingWindowProject,
  moduleContext?: LingCppModuleContext,
  filePath?: string,
  projectGlobals?: LingCppProjectGlobalContext,
  projectTypes?: LingCppProjectTypeContext,
  projectFunctions?: LingCppProjectFunctionContext
): LingCppLanguageContext {
  const parsed = parseLingCpp(source);
  const designerBindings = getLingCppDesignerBindings(source, designerProject, filePath, moduleContext);
  const effectiveTypes = createEffectiveLingCppTypeContext(projectTypes, moduleContext);
  return {
    source,
    filePath,
    ast: parsed.ast,
    program: parsed.program,
    symbolIndex: parsed.symbolIndex,
    diagnostics: getLingCppSemanticDiagnostics(source, designerProject, filePath, moduleContext, projectGlobals, projectTypes, projectFunctions),
    designerBindings,
    designerProject,
    moduleContext,
    moduleContributions: getLingCppModuleCompletionItems(moduleContext),
    projectGlobals,
    projectTypes: effectiveTypes,
    projectFunctions
  };
}

export function getLingCppCompletions(context: LingCppCompletionContext, moduleContext?: LingCppModuleContext): LingCppCompletionItem[] {
  const languageContext = buildLingCppLanguageContext(context.source, undefined, moduleContext);
  return getLingCppCompletionItems(context, languageContext);
}

export function getLingCppBilingualCompletions(
  context: LingCppCompletionContext,
  designerProject?: LingWindowProject,
  moduleContext?: LingCppModuleContext
): LingCppCompletionItem[] {
  const languageContext = buildLingCppLanguageContext(context.source, designerProject, moduleContext);
  return getLingCppCompletionItems(context, languageContext);
}

export function getLingCppCompletionItems(
  context: LingCppCompletionContext,
  languageContext = buildLingCppLanguageContext(context.source)
): LingCppCompletionItem[] {
  // 多行文本块内容行/结束标记不弹补全：块内文本不是可执行语句。
  {
    const sourceLines = context.source.split(/\r?\n/u);
    if (collectLingCppTextBlockOpaqueLines(
      scanLingCppTextBlockRanges(sourceLines),
      sourceLines.length
    ).has(context.line)) return [];
  }
  // # 前缀触发常量专用补全：光标前缀形如 `#` 或 `#部分名` 时只出常量清单，
  // 且 # 已在源码中，上屏只补裸名，避免 ## 重复前缀。
  {
    const triggerLineText = context.source.split(/\r?\n/u)[context.line - 1] || '';
    const triggerPrefix = triggerLineText.slice(0, Math.max(0, context.column - 1));
    if (!triggerLineText.trimStart().startsWith('@') && /#([\p{L}_][\p{L}\p{N}_]*)?$/u.test(triggerPrefix) && !isInsideQuotedOrCommentText(triggerPrefix)) {
      return dedupeLingCppCompletionItems(getLingCppConstantCompletionItems(languageContext, { bareInsertText: true }), context.triggerText);
    }
  }
  const controlReferenceCompletion = getLingCppControlReferenceCompletion(
    context.source,
    context.line,
    context.column,
    languageContext.designerProject as LingWindowProject | undefined,
    languageContext.moduleContext,
    languageContext.filePath
  );
  if (controlReferenceCompletion) {
    const designerSymbols = controlReferenceCompletion.symbols.map(symbol => ({
      label: symbol.name,
      kind: 'type' as const,
      insertText: symbol.name,
      detail: `${symbol.kind === 'resource' ? '设计器资源' : '设计器控件'} · ${symbol.controlType}`,
      documentation: `窗口：${symbol.windowName}\n名称：${symbol.name}\n类型：${symbol.controlType}\n参数：${controlReferenceCompletion.parameter.name}`,
      aliases: [symbol.controlType, symbol.windowName, '控件', '组件'],
      category: 'designer' as const
    }));
    const runtimeVariables = controlReferenceCompletion.runtimeVariables.map(variable => ({
      label: variable.name,
      kind: 'type' as const,
      insertText: variable.name,
      detail: `${variable.kind === 'local' ? '局部控件变量' : '控件参数'} · ${variable.type}`,
      documentation: `类型化运行时控件引用：${variable.name}\n类型：${variable.type}\n无效引用上的操作会安全失败。`,
      aliases: [variable.type, '控件变量', '运行时控件'],
      category: 'symbol' as const
    }));
    const currentWindow = controlReferenceCompletion.acceptsCurrentWindow ? [{
      label: '当前窗口',
      kind: 'type' as const,
      insertText: '当前窗口',
      detail: '只读控件容器 · 当前窗口',
      documentation: '当前正在执行代码的窗口容器，可作为代码创建控件的父级。',
      aliases: ['窗口', '父级', '容器'],
      category: 'symbol' as const
    }] : [];
    return dedupeLingCppCompletionItems([...runtimeVariables, ...currentWindow, ...designerSymbols], context.triggerText);
  }
  const contextKind = getLingCppCompletionContextKind(context.source, context.line, context.column);
  const projectFieldItems = getProjectFieldCompletionItems(context, languageContext);
  if (projectFieldItems) return dedupeLingCppCompletionItems(projectFieldItems, context.triggerText);
  const functionLibraryItems = getFunctionLibraryCompletionItems(context, languageContext.projectFunctions);
  const lineText = context.source.split(/\r?\n/u)[context.line - 1] || '';
  if (/\p{L}[\p{L}\p{N}_]*\s*\.\s*[\p{L}\p{N}_]*$/u.test(lineText.slice(0, Math.max(0, context.column - 1)))) {
    return dedupeLingCppCompletionItems(functionLibraryItems, context.triggerText);
  }
  const symbolItems = getCurrentSymbolCompletionItems(languageContext, context.line);
  const designerProject = languageContext.designerProject as LingWindowProject | undefined;
  const windowPlacementItems = getOpenWindowPlacementCompletionItems(context);
  if (windowPlacementItems) {
    return dedupeLingCppCompletionItems(windowPlacementItems, context.triggerText);
  }
  const windowTargetItems = getOpenWindowTargetCompletionItems(context, designerProject);
  if (windowTargetItems) {
    return dedupeLingCppCompletionItems(windowTargetItems, context.triggerText);
  }
  const designerItems = getDesignerCompletionItems(context.source, designerProject, languageContext.moduleContext);
  const moduleItems = languageContext.moduleContributions;
  const catalogItems = getCatalogCompletionItems(contextKind);
  return dedupeLingCppCompletionItems(
    rankLingCppCompletionItems([...functionLibraryItems, ...symbolItems, ...designerItems, ...moduleItems, ...catalogItems], contextKind),
    context.triggerText
  );
}

export function getLingCppHover(
  context: LingCppCompletionContext,
  languageContext = buildLingCppLanguageContext(context.source)
): LingCppHover | undefined {
  // 多行文本块内容行不提供悬停：块内文本不是符号。
  {
    const hoverLines = context.source.split(/\r?\n/u);
    if (collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(hoverLines), hoverLines.length).has(context.line)) return undefined;
  }
  const controlReference = getLingCppControlReferenceAtPosition(
    context.source,
    context.line,
    context.column,
    languageContext.designerProject as LingWindowProject | undefined,
    languageContext.moduleContext,
    languageContext.filePath
  );
  if (controlReference?.symbol) {
    return {
      line: context.line,
      column: context.column,
      range: {
        startLine: controlReference.range.startLine,
        startColumn: controlReference.range.startColumn,
        endLine: controlReference.range.endLine,
        endColumn: controlReference.range.endColumn
      },
      contents: [
        `**${controlReference.symbol.name}**`,
        `${controlReference.symbol.kind === 'resource' ? '设计器资源' : '设计器控件'} · ${controlReference.symbol.controlType}`,
        `所属窗口：${controlReference.symbol.windowName}`,
        `命令参数：${controlReference.canonicalCommandName} / ${controlReference.parameter.name}`,
        'Ctrl+单击或右键选择“跳转到控件”可在可视化设计器中定位。'
      ].join('\n\n')
    };
  }
  const constantHover = getLingCppConstantReferenceAtPosition(context.source, context.line, context.column, languageContext);
  if (constantHover) return constantHover;
  const nodes = languageContext.symbolIndex.byLine[context.line] || [];
  const structuralNode = nodes.find(item => item.kind !== 'program' && item.kind !== 'statement');
  if (structuralNode) {
    return {
      line: context.line,
      column: context.column,
      range: structuralNode.range,
      contents: hoverTextForAstNode(structuralNode)
    };
  }

  const hoveredWord = getLingCppWordAtPosition(context.source, context.line, context.column);
  if (hoveredWord) {
    const completion = getLingCppCompletionItems({
      ...context,
      triggerText: hoveredWord.text
    }, languageContext).find(item => item.label === hoveredWord.text);
    if (completion) {
      return {
        line: context.line,
        column: context.column,
        range: {
          startLine: context.line,
          startColumn: hoveredWord.startColumn,
          endLine: context.line,
          endColumn: hoveredWord.endColumn
        },
        contents: formatLingCppCompletionHover(completion)
      };
    }
  }

  const node = nodes.find(item => item.kind !== 'program' && item.kind !== 'statement') || nodes[0];
  if (!node) return undefined;
  return {
    line: context.line,
    column: context.column,
    range: node.range,
    contents: hoverTextForAstNode(node)
  };
}

function getLingCppWordAtPosition(
  source: string,
  lineNumber: number,
  columnNumber: number
): { text: string; startColumn: number; endColumn: number } | undefined {
  const line = splitLines(source)[lineNumber - 1];
  if (line === undefined) return undefined;
  const isWordCharacter = (value: string) => /[\p{L}\p{N}_]/u.test(value);
  let offset = Math.max(0, Math.min(line.length, columnNumber - 1));
  if (!isWordCharacter(line[offset] || '') && offset > 0 && isWordCharacter(line[offset - 1])) {
    offset -= 1;
  }
  if (!isWordCharacter(line[offset] || '')) return undefined;
  let start = offset;
  let end = offset + 1;
  while (start > 0 && isWordCharacter(line[start - 1])) start -= 1;
  while (end < line.length && isWordCharacter(line[end])) end += 1;
  return { text: line.slice(start, end), startColumn: start + 1, endColumn: end + 1 };
}

export function getLingCppSourceDefinitionAtPosition(
  source: string,
  lineNumber: number,
  columnNumber: number
): LingCppAstNode | undefined {
  const word = getLingCppWordAtPosition(source, lineNumber, columnNumber)?.text;
  if (!word || word === '当前窗口') return undefined;
  const parsed = parseLingCpp(source);
  const normalized = normalizeIdentifier(word);
  const activeMethod = [...parsed.symbolIndex.methods, ...parsed.symbolIndex.events]
    .find(node => lineNumber >= node.range.startLine && lineNumber <= node.range.endLine);
  const candidates = parsed.symbolIndex.byName[normalized] || [];
  if (activeMethod) {
    const scoped = candidates
      .filter(node => (node.kind === 'local' || node.kind === 'parameter') && node.parentId === activeMethod.id && node.range.startLine <= lineNumber)
      .sort((left, right) => right.range.startLine - left.range.startLine)[0];
    if (scoped) return scoped;
  }
  return candidates.find(node => node.kind === 'member')
    || candidates.find(node => node.kind === 'method' || node.kind === 'event')
    || candidates.find(node => node.kind === 'class' || node.kind === 'data-type')
    || candidates[0];
}

function formatLingCppCompletionHover(item: LingCppCompletionItem): string {
  const signature = item.signature || (item.kind === 'function' ? item.insertText.replace(/\$\d+/gu, '参数') : item.label);
  return [
    `**${signature}**`,
    item.documentation || item.audienceText || item.detail,
    item.returnType ? `返回值：${item.returnType}` : '',
    item.example ? `示例：\`${item.example}\`` : ''
  ].filter(Boolean).join('\n\n');
}

function getProjectFieldCompletionItems(
  context: LingCppCompletionContext,
  languageContext: LingCppLanguageContext
): LingCppCompletionCatalogItem[] | undefined {
  const projectTypes = languageContext.projectTypes;
  if (!projectTypes?.dataTypes.length) return undefined;
  const prefix = (splitLines(context.source)[Math.max(0, context.line - 1)] || '').slice(0, Math.max(0, context.column - 1));
  const access = prefix.match(/([\p{L}_][\p{L}\p{N}_]*(?:\s*\.\s*[\p{L}_][\p{L}\p{N}_]*)*)\s*\.\s*[\p{L}\p{N}_]*$/u);
  if (!access) return undefined;
  const segments = (access[1] || '').split(/\s*\.\s*/u);
  const root = segments.shift() || '';
  const scope = new Map<string, string>();
  (languageContext.projectGlobals?.globals || []).forEach(global => scope.set(normalizeIdentifier(global.name), global.type));
  languageContext.program.classes.forEach(cls => {
    if (context.line < cls.line || context.line > (cls.endLine || Number.MAX_SAFE_INTEGER)) return;
    cls.members.forEach(member => scope.set(normalizeIdentifier(member.name), member.type));
    cls.methods.forEach(method => {
      if (context.line < method.line || context.line > (method.endLine || method.line)) return;
      method.parameters.forEach(parameter => scope.set(normalizeIdentifier(parameter.name), parameter.type));
      (method.locals || []).filter(local => local.line <= context.line).forEach(local => scope.set(normalizeIdentifier(local.name), local.type));
    });
  });
  const ownerTypeName = resolveProjectFieldPathType(scope.get(normalizeIdentifier(root)), segments, projectTypes);
  const owner = projectTypes.dataTypes.find(dataType => normalizeIdentifier(dataType.name) === normalizeIdentifier(ownerTypeName || ''));
  if (!owner) return undefined;
  return owner.fields.map(field => createLingCppCatalogItem({
    label: field.name,
    kind: 'type',
    insertText: field.name,
    detail: `${owner.name} 字段 · ${field.type}${field.isArray ? '[]' : ''}`,
    documentation: field.note || (owner.origin === 'module'
      ? `模块 ${owner.sourceModuleName || owner.sourceModuleId || '未知模块'} 公开记录 ${owner.name} 的字段。`
      : `项目自定义数据类型 ${owner.name} 的字段。`),
    category: 'symbol',
    source: 'symbol',
    sortRank: 0
  }));
}

/** 常量值 → 中文展示文本（悬停与补全文档共用）。 */
function formatLingCppConstantValue(value: number | string | boolean): string {
  if (typeof value === 'boolean') return value ? '真' : '假';
  if (typeof value === 'string') return `"${value}"`;
  return String(value);
}

/** 判断行前缀是否处于未闭合字符串或注释内（# 触发补全前的一级防护）。 */
function isInsideQuotedOrCommentText(prefix: string): boolean {
  const trimmedStart = prefix.trimStart();
  if (trimmedStart.startsWith('//') || trimmedStart.startsWith("'") || trimmedStart.startsWith('注释 ')) return true;
  let quote: '"' | '“' | null = null;
  for (let index = 0; index < prefix.length; index += 1) {
    const character = prefix[index] || '';
    if (quote === '"' && character === '\\') { index += 1; continue; }
    if (!quote && (character === '"' || character === '“')) { quote = character; continue; }
    if (quote === '"' && character === '"') quote = null;
    else if (quote === '“' && character === '”') quote = null;
  }
  return quote !== null;
}

/**
 * `#常量名` 引用诊断：# 前缀强制按常量解析。
 * 未知常量、赋值只读常量都会给出中文错误；已安装但未启用模块的常量会提示启用路径。
 */
function getConstantReferenceDiagnostics(
  source: string,
  projectConstants: LingCppConstant[],
  moduleContext?: LingCppModuleContext
): LingCppDiagnostic[] {
  const lines = splitLines(source);
  const opaqueLines = collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(lines), lines.length);
  const knownNames = new Set<string>([
    ...projectConstants.map(constant => normalizeIdentifier(constant.name)),
    ...getModuleConstants(moduleContext?.enabledModules || []).map(constant => normalizeIdentifier(constant.name)),
    ...LING_CPP_BUILTIN_CONSTANTS.map(constant => normalizeIdentifier(constant.name))
  ]);
  const diagnostics: LingCppDiagnostic[] = [];
  lines.forEach((lineText, index) => {
    const lineNumber = index + 1;
    if (opaqueLines.has(lineNumber)) return;
    const trimmed = lineText.trimStart();
    // @ 内嵌 C++ 行逐字透传：其中的 #include/#define 不是常量引用，不得诊断。
    if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('//') || trimmed.startsWith("'") || trimmed.startsWith('注释 ')) return;
    const masked = lineText.replace(/"(?:\\.|[^"\\])*"|“[^”]*”/gu, match => ' '.repeat(match.length));
    for (const match of masked.matchAll(/#([\p{L}_][\p{L}\p{N}_]*)/gu)) {
      const name = match[1] || '';
      const after = masked.slice((match.index || 0) + match[0].length).trimStart();
      if (/^[=＝](?!=)/u.test(after)) {
        diagnostics.push(createDiagnostic('error', lineNumber, lineText.trim(), `常量 #${name} 是只读值，不能重新赋值。`, '请改用局部变量或项目全局变量保存运行时变化的值。'));
        continue;
      }
      if (knownNames.has(normalizeIdentifier(name))) continue;
      const owner = findModuleConstantOwner(name, [...(moduleContext?.enabledModules || []), ...(moduleContext?.availableModules || [])]);
      diagnostics.push({
        id: `lingcpp-constant-reference-unknown-${normalizeIdentifier(name)}-${lineNumber}`,
        line: lineNumber,
        level: 'error',
        message: `常量 #${name} 不存在。`,
        codeSnippet: lineText.trim(),
        suggestion: owner
          ? `该常量由模块 ${owner.moduleName}（${owner.moduleId}）提供，请在模块管理中启用该模块后重试。`
          : '请检查常量名拼写，或先在项目常量表中定义该常量。'
      });
    }
  });
  return diagnostics;
}

/** 常量补全清单（项目常量 + 启用模块常量），统一以 #name 规范形态上屏。 */
export function getLingCppConstantCompletionItems(
  languageContext: LingCppLanguageContext,
  options?: { bareInsertText?: boolean }
): LingCppCompletionCatalogItem[] {
  const bare = options?.bareInsertText === true;
  const insertFor = (name: string) => (bare ? name : `#${name}`);
  const globalsFilePath = languageContext.projectGlobals?.filePath || languageContext.filePath || '项目全局变量.lcpp';
  const projectItems = (languageContext.projectGlobals?.constants || languageContext.program.constants)
    .map(constant => createLingCppCatalogItem({
      label: `#${constant.name}`,
      kind: 'type',
      insertText: insertFor(constant.name),
      detail: `项目常量 · ${constant.type}`,
      documentation: `项目常量：#${constant.name}\n类型：${constant.type}\n值：${constant.initialValue}\n文件：${globalsFilePath}`,
      aliases: [constant.name, '常量'],
      category: 'symbol',
      source: 'symbol',
      sortRank: 0
    }));
  const showAdvanced = languageContext.moduleContext?.showAdvancedApi === true;
  const moduleItems = getModuleConstants(languageContext.moduleContext?.enabledModules || [])
    .filter(constant => showAdvanced || constant.level !== 'advanced')
    .map(constant => createLingCppCatalogItem({
      label: `#${constant.name}`,
      kind: 'type',
      insertText: insertFor(constant.name),
      detail: `模块常量 · ${constant.moduleName}`,
      documentation: `模块常量：#${constant.name}\n类型：${constant.type}\n值：${formatLingCppConstantValue(constant.value)}\n来源模块：${constant.moduleName}（${constant.moduleId}）\n说明：${constant.description}`,
      aliases: [constant.name, constant.moduleName, constant.moduleId, '常量'],
      category: 'symbol',
      source: 'symbol',
      sortRank: 0
    }));
  // 内置常量排在最后且被项目/模块常量同名遮蔽：用户自定义永远优先。
  const reservedNames = new Set<string>([
    ...(languageContext.projectGlobals?.constants || languageContext.program.constants).map(constant => normalizeIdentifier(constant.name)),
    ...getModuleConstants(languageContext.moduleContext?.enabledModules || []).map(constant => normalizeIdentifier(constant.name))
  ]);
  const builtinItems = getBuiltinLingCppConstants(reservedNames)
    .map(constant => createLingCppCatalogItem({
      label: `#${constant.name}`,
      kind: 'type',
      insertText: insertFor(constant.name),
      detail: `内置常量 · ${constant.type}`,
      documentation: `内置常量：#${constant.name}\n类型：${constant.type}\n值：${formatBuiltinConstantDisplayValue(constant)}\n说明：${constant.description}`,
      aliases: [constant.name, '常量', '内置'],
      category: 'symbol',
      source: 'symbol',
      sortRank: 0
    }));
  return [...projectItems, ...moduleItems, ...builtinItems];
}

/** 光标是否落在某个 #常量名 引用上（含 # 前缀），返回悬停信息。 */
export function getLingCppConstantReferenceAtPosition(
  source: string,
  lineNumber: number,
  columnNumber: number,
  languageContext: LingCppLanguageContext
): LingCppHover | undefined {
  const line = splitLines(source)[lineNumber - 1];
  if (line === undefined) return undefined;
  const offset = Math.max(0, Math.min(line.length, columnNumber - 1));
  for (const match of line.matchAll(/#([\p{L}_][\p{L}\p{N}_]*)/gu)) {
    const start = match.index || 0;
    const end = start + match[0].length;
    if (offset < start || offset > end) continue;
    const name = match[1] || '';
    const normalized = normalizeIdentifier(name);
    const projectConstant = (languageContext.projectGlobals?.constants || languageContext.program.constants)
      .find(constant => normalizeIdentifier(constant.name) === normalized);
    if (projectConstant) {
      return {
        line: lineNumber,
        column: columnNumber,
        range: { startLine: lineNumber, startColumn: start + 1, endLine: lineNumber, endColumn: end + 1 },
        contents: [
          `**#${projectConstant.name}**`,
          `项目常量 · 类型：${projectConstant.type || '未标注'} · 值：${projectConstant.initialValue}`,
          '只读编译期常量；来源文件：项目全局变量表。'
        ].join('\n\n')
      };
    }
    const moduleConstant = getModuleConstants(languageContext.moduleContext?.enabledModules || [])
      .find(constant => normalizeIdentifier(constant.name) === normalized);
    if (moduleConstant) {
      return {
        line: lineNumber,
        column: columnNumber,
        range: { startLine: lineNumber, startColumn: start + 1, endLine: lineNumber, endColumn: end + 1 },
        contents: [
          `**#${moduleConstant.name}**`,
          `模块常量 · 类型：${moduleConstant.type} · 值：${formatLingCppConstantValue(moduleConstant.value)}`,
          `来源模块：${moduleConstant.moduleName}（${moduleConstant.moduleId}）`,
          moduleConstant.description
        ].join('\n\n')
      };
    }
    const builtinConstant = getBuiltinLingCppConstants().find(constant => normalizeIdentifier(constant.name) === normalized);
    if (builtinConstant) {
      return {
        line: lineNumber,
        column: columnNumber,
        range: { startLine: lineNumber, startColumn: start + 1, endLine: lineNumber, endColumn: end + 1 },
        contents: [
          `**#${builtinConstant.name}**`,
          `内置常量 · 类型：${builtinConstant.type} · 值：${formatBuiltinConstantDisplayValue(builtinConstant)}`,
          builtinConstant.description
        ].join('\n\n')
      };
    }
    return undefined;
  }
  return undefined;
}

function getCurrentSymbolCompletionItems(languageContext: LingCppLanguageContext, line: number): LingCppCompletionCatalogItem[] {
  const activeMethodNode = [
    ...languageContext.symbolIndex.methods,
    ...languageContext.symbolIndex.events
  ].find(node => line >= node.range.startLine && line <= node.range.endLine);
  const nodes = [
    ...languageContext.symbolIndex.constants,
    ...languageContext.symbolIndex.classes,
    ...languageContext.symbolIndex.members,
    ...languageContext.symbolIndex.locals.filter(node => activeMethodNode && node.parentId === activeMethodNode.id),
    ...languageContext.symbolIndex.methods,
    ...languageContext.symbolIndex.events
  ];
  const currentItems = nodes
    .filter(node => Boolean(node.name?.trim()))
    .map(node => createLingCppCatalogItem({
      label: node.name,
      kind: completionKindForAstNode(node),
      insertText: node.kind === 'method' || node.kind === 'event' ? `${node.name}($1)` : node.name,
      detail: symbolDetailForAstNode(node),
      documentation: `当前源码符号：${node.name}\n第 ${node.range.startLine} 行`,
      category: 'symbol',
      source: 'symbol',
      sortRank: 0,
      isSnippet: node.kind === 'method' || node.kind === 'event'
    }));
  const constantItems = getLingCppConstantCompletionItems(languageContext);
  const globalItems = (languageContext.projectGlobals?.globals || languageContext.program.globals)
    .map(global => createLingCppCatalogItem({
      label: global.name,
      kind: 'type',
      insertText: global.name,
      detail: `项目全局变量 · ${global.type}`,
      documentation: `项目全局变量：${global.name}\n类型：${global.type}\n文件：${languageContext.projectGlobals?.filePath || languageContext.filePath || '项目全局变量.lcpp'}`,
      category: 'symbol',
      source: 'symbol',
      sortRank: 0
    }));
  const projectTypeItems = (languageContext.projectTypes?.dataTypes || languageContext.program.dataTypes)
    .filter(dataType => dataType.origin !== 'module')
    .map(dataType => createLingCppCatalogItem({
    label: dataType.name,
    kind: 'type',
    insertText: dataType.name,
    detail: '项目自定义数据类型',
    documentation: `记录型值类型：${dataType.name}\n字段：${dataType.fields.map(field => `${field.type}${field.isArray ? '[]' : ''} ${field.name}`).join('、') || '无'}\n文件：${languageContext.projectTypes?.filePath || languageContext.filePath || '项目数据类型.lcpp'}`,
    category: 'symbol',
    source: 'symbol',
    sortRank: 0
  }));
  const currentWindowItem = activeMethodNode ? [createLingCppCatalogItem({
    label: '当前窗口',
    kind: 'type',
    insertText: '当前窗口',
    detail: '只读控件容器 · 当前窗口',
    documentation: '当前正在执行代码的窗口容器；可传给控件创建命令，不能赋值。',
    aliases: ['窗口', '父级', '容器'],
    category: 'symbol',
    source: 'symbol',
    sortRank: 0
  })] : [];
  return [...currentWindowItem, ...projectTypeItems, ...constantItems, ...globalItems, ...currentItems];
}

function completionKindForAstNode(node: LingCppAstNode): LingCppCompletionItem['kind'] {
  if (node.kind === 'class') return 'type';
  if (node.kind === 'constant' || node.kind === 'global' || node.kind === 'member' || node.kind === 'local') return 'type';
  if (node.kind === 'event') return 'event';
  if (node.kind === 'method' || node.kind === 'constructor' || node.kind === 'destructor') return 'function';
  return 'keyword';
}

function symbolDetailForAstNode(node: LingCppAstNode): string {
  if (node.kind === 'class') return node.type ? `当前源码类 · 继承 ${node.type}` : '当前源码类';
  if (node.kind === 'function-library') return '当前项目功能库 · 无状态';
  if (node.kind === 'constant') return `项目常量 · ${node.type || '未标注类型'}`;
  if (node.kind === 'global') return `项目全局变量 · ${node.type || '未标注类型'}`;
  if (node.kind === 'member') return `当前成员 · ${node.type || '未标注类型'}`;
  if (node.kind === 'local') return `${node.isConstant ? '当前子程序局部常量（只读）' : '当前子程序局部变量'} · ${node.type || '未标注类型'}`;
  if (node.kind === 'event') return '当前事件处理器';
  if (node.kind === 'method' || node.kind === 'constructor' || node.kind === 'destructor') return `当前方法 · ${node.returnType || '空'}`;
  return '当前源码符号';
}

function hoverTextForAstNode(node: LingCppAstNode): string {
  if (node.kind === 'package') return `包：${node.name}`;
  if (node.kind === 'use') return `使用：${node.name}`;
  if (node.kind === 'constant') return `项目常量：${node.name}\n类型：${node.type || '未标注'}\n值：${node.value || ''}\n作用域：当前项目（只读）`;
  if (node.kind === 'global') return `项目全局变量：${node.name}\n类型：${node.type || '未标注'}\n作用域：当前项目`;
  if (node.kind === 'class') return node.type ? `类：${node.name}\n基础类：${node.type}` : `类：${node.name}`;
  if (node.kind === 'function-library') return `功能库：${node.name}\n作用域：当前项目\n调用：${node.name}.功能名(...)`;
  if (node.kind === 'member') return `成员：${node.name}\n类型：${node.type || '未标注'}\n访问：${node.access || '私有'}`;
  if (node.kind === 'local') return `${node.isConstant ? '局部常量' : '局部变量'}：${node.name}\n类型：${node.type || '未标注'}\n作用域：当前子程序${node.isConstant ? '\n状态：只读，运行时初始化一次' : ''}`;
  if (node.kind === 'event') return `事件处理器：${node.name}`;
  if (node.kind === 'constructor') return `构造函数：${node.name}`;
  if (node.kind === 'destructor') return `析构函数：${node.name}`;
  if (node.kind === 'method') return `方法：${node.name}\n返回：${node.returnType || '空'}`;
  if (node.kind === 'parameter') return `参数：${node.name}\n类型：${node.type || '对象'}`;
  if (node.kind === 'comment') return `备注：${node.value || node.name}`;
  return node.value || node.name;
}

export function getLingCppCompletionContextKind(source: string, line: number, _column: number): LingCppCompletionContextKind {
  const parsed = parseLingCpp(source);
  const lines = splitLines(source);
  const classEnds = findClassEndLines(lines);
  const methodEnds = findMethodEndLines(lines);
  const targetLine = Math.max(1, Math.min(line, Math.max(1, lines.length)));
  const targetText = lines[targetLine - 1]?.trim() || '';

  for (const cls of parsed.program.classes) {
    const classEnd = classEnds.get(cls.line) || cls.endLine || lines.length;
    if (targetLine < cls.line || targetLine > classEnd) continue;

    for (const method of cls.methods) {
      const methodEnd = methodEnds.get(method.line) || method.endLine || method.statements.at(-1)?.line || method.line;
      if (targetLine >= method.line && targetLine <= methodEnd) {
        return method.kind === 'event' ? 'event-body' : 'method-body';
      }
    }

    if (
      cls.members.some(member => Math.abs(member.line - targetLine) <= 1)
      || /文本型|整数型|按钮|标签|输入框|鏂囨湰鍨|鏁存暟鍨|鎸夐挳|鏍囩/u.test(targetText)
    ) {
      return 'member-section';
    }
    return 'class-body';
  }
  for (const library of parsed.program.functionLibraries) {
    if (targetLine < library.line || targetLine > (library.endLine || lines.length)) continue;
    for (const method of library.methods) {
      const methodEnd = methodEnds.get(method.line) || method.endLine || method.statements.at(-1)?.line || method.line;
      if (targetLine >= method.line && targetLine <= methodEnd) return 'method-body';
    }
    return 'class-body';
  }

  return 'top-level';
}

export function getLingCppProblems(
  source: string,
  designerProject?: LingWindowProject,
  filePath = 'src/未命名.lcpp',
  moduleContext?: LingCppModuleContext,
  projectGlobals?: LingCppProjectGlobalContext,
  projectTypes?: LingCppProjectTypeContext
): LingCppProblem[] {
  const parseDiagnostics = getLingCppSemanticDiagnostics(source, designerProject, filePath, moduleContext, projectGlobals, projectTypes);
  const parserProblems = parseDiagnostics
    .filter(diagnostic => !diagnostic.id.startsWith('lingcpp-designer-'))
    .map(diagnostic => ({
    id: diagnostic.id,
    filePath,
    line: diagnostic.line,
    level: diagnostic.level,
    source: diagnostic.id.startsWith('lingcpp-language') ? 'block' as const : 'parser' as const,
    message: diagnostic.message,
    codeSnippet: diagnostic.codeSnippet,
    suggestion: diagnostic.suggestion,
    actionKind: 'none' as const
    }));

  const designerProblems = designerProject
    ? getLingCppDesignerBindings(source, designerProject, filePath, moduleContext)
      .filter(binding => binding.status !== 'bound')
      .map(binding => ({
        id: `lingcpp-problem-${binding.status}-${binding.handlerName}-${binding.line}`,
        filePath,
        line: binding.targetLine || binding.line,
        level: binding.status === 'missing-control' ? 'warning' as const : 'info' as const,
        source: 'designer' as const,
        message: problemMessageForBinding(binding),
        codeSnippet: binding.handlerName,
        suggestion: problemSuggestionForBinding(binding),
        actionKind: binding.actionKind || actionKindForBinding(binding.status),
        actionLabel: actionLabelForBinding(binding.status),
        locationKind: binding.status === 'missing-source' ? 'insertion' as const : 'source' as const
      }))
    : [];

  return [...parserProblems, ...designerProblems];
}

export function getLingCppQuickActions(problemOrBinding: LingCppProblem | LingCppDesignerBindingHint): LingCppQuickAction[] {
  const actionKind = 'actionKind' in problemOrBinding ? problemOrBinding.actionKind : undefined;
  const kind = actionKind || ('status' in problemOrBinding ? actionKindForBinding(problemOrBinding.status) : 'none');
  if (!kind || kind === 'none') return [];

  return [{
    id: `lingcpp-action-${kind}-${'handlerName' in problemOrBinding ? problemOrBinding.handlerName : problemOrBinding.id}`,
    label: actionLabelForKind(kind),
    kind,
    targetLine: problemOrBinding.line,
    targetControlId: 'targetControlId' in problemOrBinding ? problemOrBinding.targetControlId : undefined,
    description: problemOrBinding.suggestion
  }];
}

export function getLingCppStructureView(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  moduleContext?: LingCppModuleContext
): LingCppStructureNode[] {
  const parsed = parseLingCpp(source);
  const bindings = getLingCppDesignerBindings(source, designerProject, filePath, moduleContext);
  const bindingByHandler = new Map(bindings.map(binding => [normalizeIdentifier(binding.handlerName), binding]));
  const nodes: LingCppStructureNode[] = [];

  if (parsed.program.packageName) {
    nodes.push({
      id: 'package',
      kind: 'package',
      name: parsed.program.packageName,
      detail: '包',
      line: findFirstKeywordLine(splitLines(source), KEYWORD.package) || 1
    });
  }

  parsed.program.uses.forEach((useName, index) => {
    nodes.push({
      id: `use-${index}-${useName}`,
      kind: 'use',
      name: useName,
      detail: '使用',
      line: findLineContaining(splitLines(source), KEYWORD.use, useName)
    });
  });

  parsed.program.globals.forEach(global => nodes.push({
    id: `global-${global.name}-${global.line}`,
    kind: 'global',
    name: global.name,
    detail: global.type,
    line: global.line
  }));

  parsed.program.classes.forEach(cls => {
    const classNode: LingCppStructureNode = {
      id: `class-${cls.name}-${cls.line}`,
      kind: 'class',
      name: cls.name,
      detail: cls.baseClass ? `基类：${cls.baseClass}` : '类',
      line: cls.line,
      children: []
    };

    const designerFile = extractAssociatedDesignerFile(source);
    if (designerFile) {
      classNode.children?.push({
        id: `designer-${designerFile}`,
        kind: 'designer',
        name: designerFile,
        detail: '关联设计文件',
        line: findLineContainingText(splitLines(source), designerFile) || cls.line
      });
    }

    cls.members.forEach(member => {
      classNode.children?.push({
        id: `member-${member.name}-${member.line}`,
        kind: 'member',
        name: member.name,
        detail: member.type,
        line: member.line
      });
    });

    cls.methods.forEach(method => {
      const binding = bindingByHandler.get(normalizeIdentifier(method.name));
      classNode.children?.push({
        id: `method-${method.name}-${method.line}`,
        kind: method.kind === 'constructor' || method.kind === 'destructor' || method.kind === 'event'
          ? method.kind
          : 'event',
        name: method.name,
        detail: binding?.displayText || method.returnType,
        line: method.line,
        status: binding?.status,
        targetControlId: binding?.targetControlId
      });
    });

    nodes.push(classNode);
  });

  return nodes;
}

export function getLingCppStructuredReadingRows(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  moduleContext?: LingCppModuleContext
): LingCppStructuredReadingRow[] {
  const parsed = parseLingCpp(source);
  const rows: LingCppStructuredReadingRow[] = [];
  const blocks = getLingCppReadableBlocks(source, designerProject, filePath, moduleContext);
  const blockByLine = new Map(blocks.map(block => [block.startLine, block]));
  const lines = splitLines(source);

  if (parsed.program.packageName) {
    rows.push({
      id: 'reading-package',
      group: 'package',
      name: parsed.program.packageName,
      type: '包名',
      value: parsed.program.packageName,
      note: '项目代码的命名空间入口',
      line: findFirstKeywordLine(lines, KEYWORD.package) || 1
    });
  }

  parsed.program.globals.forEach(global => rows.push({
    id: `reading-global-${global.name}-${global.line}`,
    group: 'global',
    name: global.name,
    type: global.type,
    value: [global.isArray ? '数组' : '', global.initialValue || ''].filter(Boolean).join(' · '),
    note: noteBeforeLine(lines, global.line) || '当前项目全部 LCPP 源码可用',
    line: global.line,
    editable: true,
    editKind: 'global',
    targetName: global.name,
    initialValue: global.initialValue,
    isArray: global.isArray
  }));

  parsed.program.classes.forEach(cls => {
    const classBlock = blockByLine.get(cls.line);
    rows.push({
      id: `reading-class-${cls.name}-${cls.line}`,
      group: 'class',
      name: cls.name,
      type: '类名',
      value: cls.baseClass || '',
      note: cls.baseClass ? `继承 ${cls.baseClass}` : '窗口程序的主要对象',
      line: cls.line,
      blockId: classBlock?.id
    });

    const designerFile = extractAssociatedDesignerFile(source);
    if (designerFile) {
      rows.push({
        id: `reading-designer-${designerFile}`,
        group: 'note',
        name: '关联设计文件',
        type: '设计器',
        value: designerFile,
        note: '当前源码优先匹配这个窗口布局文件',
        line: findLineContainingText(lines, designerFile) || cls.line,
        blockId: classBlock?.id
      });
    }

    cls.members.forEach(member => {
      const sourceNote = noteBeforeLine(lines, member.line);
      rows.push({
        id: `reading-member-${member.name}-${member.line}`,
        group: 'member',
        name: member.name,
        type: member.type,
        value: [
          member.isStatic ? '静态' : '',
          member.isArray ? '数组' : '',
          member.initialValue || ''
        ].filter(Boolean).join(' · '),
        note: sourceNote || memberNote(member.type, member.name),
        line: member.line
      });
    });

    cls.methods.forEach(method => {
      const block = blockByLine.get(method.line);
      const sourceNote = noteBeforeLine(lines, method.line);
      (method.locals || []).forEach(local => {
        rows.push({
          id: `reading-local-${method.name}-${local.name}-${local.line}`,
          group: 'local',
          name: local.name,
          type: local.type,
          value: [local.isConstant ? '只读' : '', local.isArray ? '数组' : '', local.initialValue || ''].filter(Boolean).join(' · '),
          note: local.note || `${local.isConstant ? '运行时初始化一次 · ' : ''}仅在 ${method.name} 内有效`,
          line: local.line,
          blockId: block?.id,
          className: cls.name,
          methodName: method.name,
          targetName: local.name,
          initialValue: local.initialValue,
          isArray: local.isArray,
          isConstant: local.isConstant
        });
      });
      if (method.kind === 'event') {
        rows.push({
          id: `reading-event-${method.name}-${method.line}`,
          group: 'event',
          name: block?.readableName?.displayName || method.name,
          type: eventKindLabel(block?.kind || 'custom-event'),
          value: block?.summary || '',
          note: sourceNote || eventNote(block?.kind || 'custom-event', block?.readableName?.subject || method.name),
          line: method.line,
          blockId: block?.id,
          status: block?.bindingStatus,
          access: method.access,
          returnType: method.returnType,
          parameters: method.parameters
        });
        method.parameters.forEach(parameter => {
          rows.push({
            id: `reading-param-${method.name}-${parameter.name}-${method.line}`,
            group: 'parameter',
            name: parameter.name,
            type: parameter.type,
            value: '',
            note: '事件执行时传入的数据',
            line: method.line,
            blockId: block?.id,
            status: block?.bindingStatus
          });
        });
        return;
      }

      rows.push({
        id: `reading-method-${method.name}-${method.line}`,
        group: method.kind === 'constructor' ? 'constructor' : 'event',
        name: method.kind === 'constructor' ? '构造()' : method.name,
        type: method.kind === 'constructor' ? '初始化' : method.returnType,
        value: block?.summary || '',
        note: sourceNote || (method.kind === 'constructor' ? '窗口初始化时执行' : '普通代码逻辑'),
        line: method.line,
        blockId: block?.id,
        access: method.access,
        returnType: method.returnType,
        isStatic: method.isStatic,
        parameters: method.parameters
      });
    });
  });

  return rows.sort((a, b) => a.line - b.line || a.id.localeCompare(b.id));
}

export function getLingCppStructuredRows(languageContext: LingCppLanguageContext): LingCppStructuredReadingRow[] {
  const rows: LingCppStructuredReadingRow[] = [];
  const source = languageContext.source;
  const designerProject = languageContext.designerProject as LingWindowProject | undefined;
  const lines = splitLines(source);
  const blocks = getLingCppReadableBlocks(
    source,
    designerProject,
    languageContext.filePath,
    languageContext.moduleContext
  );
  const blockByLine = new Map(blocks.map(block => [block.startLine, block]));
  const bindingByHandler = new Map(languageContext.designerBindings.map(binding => [normalizeIdentifier(binding.handlerName), binding]));

  if (languageContext.program.packageName) {
    rows.push({
      id: 'structured-declaration-package',
      group: 'declaration',
      name: languageContext.program.packageName,
      type: '包',
      value: languageContext.program.packageName,
      note: '源码声明：项目命名空间入口',
      line: findFirstKeywordLine(lines, KEYWORD.package) || 1,
      editable: true,
      editKind: 'package',
      targetName: languageContext.program.packageName
    });
  }

  languageContext.program.uses.forEach((useName, index) => {
    rows.push({
      id: `structured-declaration-use-${index}-${useName}`,
      group: 'declaration',
      name: useName,
      type: '使用',
      value: useName,
      note: '源码声明：引用的中文模块或运行库',
      line: findLineContaining(lines, KEYWORD.use, useName)
    });
  });

  const designerFile = extractAssociatedDesignerFile(source);
  if (designerFile) {
    rows.push({
      id: `structured-declaration-designer-${designerFile}`,
      group: 'declaration',
      name: '关联设计器文件',
      type: '设计器',
      value: designerFile,
      note: '源码声明：优先匹配这个窗口布局文件',
      line: findLineContainingText(lines, designerFile) || 1
    });
  }

  languageContext.program.functionLibraries.forEach(library => {
    rows.push({
      id: `structured-function-library-${library.name}-${library.line}`,
      group: 'class',
      name: library.name,
      type: '功能库',
      value: '无状态',
      note: '项目内自动发现；通过“功能库名.功能名(...)”调用',
      line: library.line,
      editable: false,
      className: library.name,
      targetName: library.name
    });
    library.methods.forEach(method => {
      (method.locals || []).forEach(local => rows.push({
        id: `structured-library-local-${library.name}-${method.name}-${local.name}-${local.line}`,
        group: 'local',
        name: local.name,
        type: local.type,
        value: [local.isConstant ? '只读' : '', local.isArray ? '数组' : '', local.initialValue ? `初始值 ${local.initialValue}` : ''].filter(Boolean).join(' · '),
        note: local.note || `${local.isConstant ? '运行时初始化一次 · ' : ''}仅在 ${library.name}.${method.name} 内有效`,
        line: local.line,
        editable: true,
        editKind: 'local',
        className: library.name,
        methodName: method.name,
        targetName: local.name,
        initialValue: local.initialValue,
        isArray: local.isArray,
        isConstant: local.isConstant
      }));
      rows.push({
        id: `structured-library-method-${library.name}-${method.name}-${method.line}`,
        group: 'method',
        name: method.name,
        type: method.returnType,
        value: formatParameterList(method.parameters),
        note: `${method.access === '公开' ? '对项目公开' : '仅功能库内部'} · ${noteBeforeLine(lines, method.line) || '可复用功能代码'}`,
        line: method.line,
        editable: true,
        editKind: 'method',
        className: library.name,
        targetName: method.name,
        access: method.access,
        returnType: method.returnType,
        parameters: method.parameters
      });
    });
  });

  languageContext.program.classes.forEach(cls => {
    const classBlock = blockByLine.get(cls.line);
    rows.push({
      id: `structured-class-${cls.name}-${cls.line}`,
      group: 'class',
      name: cls.name,
      type: '类',
      value: cls.baseClass || '',
      note: cls.baseClass ? `基础类：${cls.baseClass}` : '未声明基础类',
      line: cls.line,
      blockId: classBlock?.id,
      editable: true,
      editKind: 'class',
      className: cls.name,
      targetName: cls.name
    });

    cls.members.forEach(member => {
      const sourceNote = noteBeforeLine(lines, member.line);
      rows.push({
        id: `structured-member-${member.name}-${member.line}`,
        group: 'member',
        name: member.name,
        type: member.type,
        value: [
          member.access,
          member.isStatic ? '静态' : '',
          member.isArray ? '数组' : '',
          member.initialValue ? `初始值 ${member.initialValue}` : ''
        ].filter(Boolean).join(' · '),
        note: sourceNote,
        line: member.line,
        editable: true,
        editKind: 'member',
        className: cls.name,
        targetName: member.name,
        access: member.access,
        initialValue: member.initialValue,
        isStatic: member.isStatic,
        isArray: member.isArray
      });
    });

    cls.methods.forEach(method => {
      const block = blockByLine.get(method.line);
      const binding = bindingByHandler.get(normalizeIdentifier(method.name));
      const parameterText = formatParameterList(method.parameters);
      const sourceNote = noteBeforeLine(lines, method.line);
      (method.locals || []).forEach(local => {
        rows.push({
          id: `structured-local-${method.name}-${local.name}-${local.line}`,
          group: 'local',
          name: local.name,
          type: local.type,
          value: [local.isConstant ? '只读' : '', local.isArray ? '数组' : '', local.initialValue ? `初始值 ${local.initialValue}` : ''].filter(Boolean).join(' · '),
          note: local.note || `${local.isConstant ? '运行时初始化一次 · ' : ''}局部作用域：${method.name}`,
          line: local.line,
          blockId: block?.id,
          editable: true,
          editKind: 'local',
          className: cls.name,
          methodName: method.name,
          targetName: local.name,
          initialValue: local.initialValue,
          isArray: local.isArray,
          isConstant: local.isConstant
        });
      });
      if (method.kind === 'event') {
        rows.push({
          id: `structured-event-${method.name}-${method.line}`,
          group: 'event',
          name: block?.readableName?.displayName || method.name,
          type: binding?.eventName || eventKindLabel(block?.kind || 'custom-event'),
          value: bindingStatusText(binding?.status),
          note: sourceNote || binding?.detailText || eventNote(block?.kind || 'custom-event', block?.readableName?.subject || method.name),
          line: method.line,
          blockId: block?.id,
          status: binding?.status || block?.bindingStatus,
          editable: true,
          editKind: 'event',
          className: cls.name,
          targetName: method.name,
          access: method.access,
          returnType: method.returnType,
          isStatic: method.isStatic,
          parameters: method.parameters
        });
        if (parameterText) {
          rows.push({
            id: `structured-event-params-${method.name}-${method.line}`,
            group: 'event',
            name: `${method.name} 参数`,
            type: '参数',
            value: parameterText,
            note: '事件执行时传入的数据',
            line: method.line,
            blockId: block?.id,
            status: binding?.status || block?.bindingStatus
          });
        }
        return;
      }

      rows.push({
        id: `structured-method-${method.name}-${method.line}`,
        group: 'method',
        name: method.kind === 'constructor' ? '构造()' : method.kind === 'destructor' ? '析构()' : method.name,
        type: method.kind === 'constructor' ? '构造' : method.kind === 'destructor' ? '析构' : method.returnType,
        value: parameterText,
        note: sourceNote || block?.summary || (method.kind === 'constructor' ? '窗口初始化时执行' : '普通代码逻辑'),
        line: method.line,
        blockId: block?.id,
        editable: method.kind === 'method',
        editKind: method.kind === 'method' ? 'method' : undefined,
        className: cls.name,
        targetName: method.name,
        access: method.access,
        returnType: method.returnType,
        isStatic: method.isStatic,
        parameters: method.parameters
      });
    });
  });

  languageContext.designerBindings
    .filter(binding => binding.status === 'missing-source')
    .forEach(binding => {
      rows.push({
        id: `structured-event-missing-source-${binding.handlerName}-${binding.line}`,
        group: 'event',
        name: binding.handlerName,
        type: binding.eventName || '事件',
        value: bindingStatusText(binding.status),
        note: binding.message,
        line: binding.targetLine || binding.line,
        status: binding.status,
        editable: true,
        editKind: 'missing-event',
        className: binding.className,
        targetName: binding.handlerName
      });
    });

  return rows.sort((a, b) => a.line - b.line || groupOrder(a.group) - groupOrder(b.group) || a.id.localeCompare(b.id));
}

export function getReadableEventName(handlerName: string, designerProject?: LingWindowProject): ReadableEventName {
  const rawName = handlerName.trim().replace(/\(\)\s*$/u, '');
  const normalizedRaw = rawName.replace(/^_+/u, '');
  const matchedDesignerName = findDesignerReadableName(rawName, designerProject);
  const parts = normalizedRaw.split('_').filter(Boolean);
  const lastPart = parts.length > 1 ? parts[parts.length - 1] : inferEventPartFromCompactName(normalizedRaw);
  const subject = matchedDesignerName?.subject || (parts.length > 1 ? parts.slice(0, -1).join('_') : normalizedRaw.replace(lastPart, '').replace(/_+$/u, '')) || normalizedRaw || '事件';
  const eventLabel = matchedDesignerName?.eventLabel || readableEventLabel(lastPart || rawName);

  return {
    rawName,
    subject,
    eventLabel,
    displayName: `${subject} · ${eventLabel}`
  };
}

export function getLingCppReadableBlocks(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  moduleContext?: LingCppModuleContext
): LingCppReadableBlock[] {
  const parsed = parseLingCpp(source);
  const lines = splitLines(source);
  const classEnds = findClassEndLines(lines);
  const methodEnds = findMethodEndLines(lines);
  const bindings = getLingCppDesignerBindings(source, designerProject, filePath, moduleContext);
  const bindingByHandler = new Map(bindings.map(binding => [normalizeIdentifier(binding.handlerName), binding]));
  const blocks: LingCppReadableBlock[] = [];

  parsed.program.classes.forEach(cls => {
    const classEnd = classEnds.get(cls.line) || cls.endLine || cls.line;
    blocks.push({
      id: `class-${cls.name}-${cls.line}`,
      kind: 'class',
      startLine: cls.line,
      endLine: classEnd,
      title: `${cls.name} · 窗口类`,
      summary: cls.baseClass ? `继承 ${cls.baseClass}` : '窗口程序的主结构',
      actionCount: 0,
      actions: []
    });

    if (cls.members.length > 0) {
      const memberLines = cls.members.map(member => member.line);
      blocks.push({
        id: `members-${cls.name}-${memberLines[0]}`,
        kind: 'member-section',
        startLine: Math.min(...memberLines),
        endLine: Math.max(...memberLines),
        title: '成员变量',
        summary: `${cls.members.length} 个窗口/控件成员`,
        actionCount: 0,
        actions: []
      });
    }

    cls.methods.forEach(method => {
      const endLine = methodEnds.get(method.line) || method.endLine || Math.max(method.line, method.statements.at(-1)?.line || method.line);
      const binding = bindingByHandler.get(normalizeIdentifier(method.name));
      const actions = summarizeReadableActions(method.statements);
      const readableName = method.kind === 'event' ? getReadableEventName(method.name, designerProject) : undefined;
      const kind = readableBlockKind(method, binding);
      const actionSummary = summarizeActionLabels(actions);
      const title = method.kind === 'event'
        ? readableName?.displayName || method.name
        : method.kind === 'constructor'
          ? '构造函数'
          : method.kind === 'destructor'
            ? '析构函数'
            : method.name;

      blocks.push({
        id: `block-${method.kind}-${method.name}-${method.line}`,
        kind,
        startLine: method.line,
        endLine,
        title,
        summary: actionSummary || summaryForReadableBlockKind(kind),
        bindingStatus: binding?.status,
        handlerName: method.name,
        readableName,
        actionCount: actions.length,
        actions,
        targetControlId: binding?.targetControlId || binding?.controlId
      });
    });
  });

  return blocks.sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
}

export function getLingCppInlineHints(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  mode: LingCppReadingMode = 'beginner',
  moduleContext?: LingCppModuleContext
): LingCppInlineHint[] {
  if (mode === 'off') return [];
  const parsed = parseLingCpp(source);
  const blocks = getLingCppReadableBlocks(source, designerProject, filePath, moduleContext);
  const hints: LingCppInlineHint[] = [];

  parsed.program.classes.forEach(cls => {
    hints.push({
      id: `hint-class-${cls.line}`,
      line: cls.line,
      column: 1,
      text: '窗口类',
      mode,
      kind: 'class',
      hover: '这一行声明一个窗口类，控件和事件都放在这个类里面。'
    });
  });

  blocks.forEach(block => {
    if (block.kind === 'constructor') {
      hints.push({
        id: `hint-constructor-${block.startLine}`,
        line: block.startLine,
        column: 1,
        text: '窗口初始化时执行',
        mode,
        kind: 'constructor',
        hover: '构造函数通常用于设置窗口初始状态。'
      });
    }
    if (isEventReadableBlock(block.kind)) {
      hints.push({
        id: `hint-event-${block.startLine}`,
        line: block.startLine,
        column: 1,
        text: `${eventKindLabel(block.kind)}：${block.title}${block.actionCount > 0 ? ` · ${block.actionCount} 个动作` : ''}`,
        mode,
        kind: 'event',
        hover: block.summary
      });
      block.actions.forEach(action => {
        hints.push({
          id: `hint-action-${action.line}-${action.kind}`,
          line: action.line,
          column: 1,
          text: action.label,
          mode,
          kind: 'action',
          hover: actionHoverText(action.kind)
        });
      });
    }
  });

  return hints;
}

export function getLingCppEventBlockHighlights(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  moduleContext?: LingCppModuleContext
): LingCppEventBlockHighlight[] {
  return getLingCppReadableBlocks(source, designerProject, filePath, moduleContext)
    .filter(block => isEventReadableBlock(block.kind) || block.kind === 'constructor' || block.kind === 'destructor')
    .map(block => ({
      id: `highlight-${block.id}`,
      blockId: block.id,
      startLine: block.startLine,
      endLine: block.endLine,
      kind: block.kind,
      bindingStatus: block.bindingStatus,
      actionKinds: block.actions.map(action => action.kind)
    }));
}

export function formatLingCpp(source: string): string {
  const lines = splitLines(source);
  const opaqueLines = collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(lines), lines.length);
  const formatted: string[] = [];
  const opaqueOutputIndices = new Set<number>();
  let bodyIndent = 0;
  let inClass = false;
  let inMethod = false;
  let previousStructuralKind = '';
  const controlStack: Array<{ family: string; selectBranchOpen?: boolean }> = [];

  const pushBlankBefore = (kind: string) => {
    const needsBlank = formatted.length > 0
      && formatted[formatted.length - 1] !== ''
      && kind !== previousStructuralKind
      && ['class', 'access', 'constructor', 'destructor', 'event', 'method'].includes(kind);
    if (needsBlank) formatted.push('');
  };

  const pushLine = (line: string, kind: string) => {
    pushBlankBefore(kind);
    formatted.push(line);
    previousStructuralKind = kind;
  };

  lines.forEach((rawLine, index) => {
    // 多行文本块内容行与结束标记原样输出：不 trim、不重缩进、不参与空行折叠。
    if (opaqueLines.has(index + 1)) {
      opaqueOutputIndices.add(formatted.length);
      formatted.push(rawLine);
      return;
    }
    const trimmed = rawLine.trim();
    if (!trimmed) {
      return;
    }

    if (isClassEnd(trimmed)) {
      bodyIndent = 0;
      inMethod = false;
      inClass = false;
      pushLine(trimmed, 'class-end');
      return;
    }

    if (isAccessLine(trimmed)) {
      bodyIndent = 0;
      inMethod = false;
      inClass = true;
      pushLine(trimmed, 'access');
      return;
    }

    if (isClassStart(trimmed) || startsKeyword(trimmed, KEYWORD.package) || startsKeyword(trimmed, KEYWORD.use)) {
      bodyIndent = 0;
      inMethod = false;
      if (isClassStart(trimmed)) inClass = true;
      pushLine(trimmed, isClassStart(trimmed) ? 'class' : startsKeyword(trimmed, KEYWORD.use) ? 'use' : 'package');
      return;
    }

    const control = parseLingCppControlFlowLine(trimmed);
    if (control?.role === 'end') {
      const top = controlStack.at(-1);
      const closeDepth = top?.family === 'select' && top.selectBranchOpen ? 2 : 1;
      bodyIndent = Math.max(0, bodyIndent - closeDepth);
      if (top?.family === control.family) controlStack.pop();
    } else if (control?.role === 'branch') {
      const top = controlStack.at(-1);
      if (control.family === 'select') {
        if (top?.family === 'select' && top.selectBranchOpen) bodyIndent = Math.max(0, bodyIndent - 1);
      } else {
        bodyIndent = Math.max(0, bodyIndent - 1);
      }
    }

    if (isMethodStart(trimmed)) {
      inMethod = true;
      bodyIndent = 0;
      pushLine(`${' '.repeat(4)}${trimmed}`, methodStructuralKind(trimmed));
    } else if (inMethod) {
      pushLine(`${' '.repeat(8 + bodyIndent * 4)}${trimmed}`, 'statement');
    } else if (inClass) {
      pushLine(`${' '.repeat(4)}${trimmed}`, 'member');
    } else {
      pushLine(trimmed, 'top');
    }

    if (control?.role === 'start') {
      controlStack.push({ family: control.family || '', selectBranchOpen: false });
      bodyIndent += 1;
    } else if (control?.role === 'branch') {
      const top = controlStack.at(-1);
      if (top?.family === 'select') top.selectBranchOpen = true;
      bodyIndent += 1;
    }
  });

  // 连续空行折叠为最多一行，但文本块内容行（含空行）不参与折叠。
  const collapsed: string[] = [];
  let blankRunStart = -1;
  const closeBlankRun = () => {
    if (blankRunStart >= 0 && collapsed.length - blankRunStart > 1) {
      collapsed.length = blankRunStart + 1;
    }
    blankRunStart = -1;
  };
  formatted.forEach((line, index) => {
    if (line === '' && !opaqueOutputIndices.has(index)) {
      if (blankRunStart < 0) blankRunStart = collapsed.length;
      collapsed.push(line);
      return;
    }
    closeBlankRun();
    collapsed.push(line);
  });
  closeBlankRun();
  return collapsed.join('\n').replace(/\s+$/u, '');
}

export const lingCppLanguageService = {
  getDiagnostics: getLingCppSemanticDiagnostics,
  getCompletions: getLingCppCompletionItems,
  getHover: getLingCppHover,
  getDocumentSymbols: getLingCppSymbols,
  getFoldingRanges: getLingCppFoldingRanges,
  applyAstEdit: applyLingCppAstEdit,
  formatDocument: formatLingCpp
} as const;

export function getLingCppDesignerBindings(
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string,
  moduleContext?: LingCppModuleContext
): LingCppDesignerBindingHint[] {
  if (!designerProject) return [];

  const parsed = parseLingCpp(source);
  const sourceClassNames = new Set(parsed.program.classes.map(cls => normalizeIdentifier(cls.name)));
  const currentWindows = selectDesignerWindows(designerProject, source, filePath, sourceClassNames);
  if (currentWindows.length === 0) return [];

  const sourceEvents = parsed.program.classes.flatMap(cls =>
    cls.methods
      .filter(method => method.kind === 'event')
      .map(method => ({ className: cls.name, handlerName: method.name, line: method.line }))
  );
  const classInsertionLineByName = new Map(parsed.program.classes.map(cls => [
    normalizeIdentifier(cls.name),
    Math.max(cls.line, cls.endLine || cls.methods.at(-1)?.endLine || cls.methods.at(-1)?.line || cls.line)
  ]));
  const fallbackDiagnosticLine = parsed.program.classes[0]?.line || 1;
  const sourceEventMap = new Map(sourceEvents.map(event => [normalizeIdentifier(event.handlerName), event]));
  const expectedBindings = collectDesignerEventBindings(currentWindows, designerProject.resources || []);
  const expectedMap = new Map(expectedBindings.map(binding => [normalizeIdentifier(binding.handlerName), binding]));
  const moduleCallbackHandlers = collectModuleCallbackHandlerNames(source, moduleContext);
  const hints: LingCppDesignerBindingHint[] = [];

  sourceEvents.forEach(event => {
    const normalizedHandler = normalizeIdentifier(event.handlerName);
    const expected = expectedMap.get(normalizedHandler);
    if (expected) {
      hints.push({
        status: 'bound',
        line: event.line,
        handlerName: event.handlerName,
        className: event.className,
        controlName: expected.controlName,
        controlId: expected.controlId,
        eventName: expected.eventName,
        windowId: expected.windowId,
        message: `已绑定设计器事件：${expected.controlName || expected.className || '窗口'} / ${expected.eventName}`,
        suggestion: '可从提示入口跳转到设计器中的绑定控件。'
      });
      return;
    }

    const windowEvent = findWindowEventMatch(event.handlerName, event.className, currentWindows);
    if (windowEvent) {
      const windowHint: LingCppDesignerBindingHint = {
        status: 'bound',
        line: event.line,
        handlerName: event.handlerName,
        className: event.className,
        controlName: windowEvent.title || windowEvent.className,
        eventName: 'Window',
        windowId: windowEvent.id,
        message: `Window event recognized: ${event.handlerName}`,
        suggestion: 'This is a window-level event and is not checked as a control event.'
      };
      hints.push(windowHint);
      return;
    }

    if (moduleCallbackHandlers.has(normalizedHandler)) return;

    const inferredControlName = inferControlNameFromHandler(event.handlerName);
    const windowMatch = currentWindows.find(win => normalizeIdentifier(win.className) === normalizeIdentifier(event.className));
    const controlExists = currentWindows.some(win =>
      win.controls.some(control => normalizeIdentifier(control.name) === normalizeIdentifier(inferredControlName))
    ) || (designerProject.resources || []).some(resource => (
      (resource.type === 'FileDialog' || resource.type === 'Clock')
      && currentWindows.some(win => win.id === resource.ownerWindowId)
      && normalizeIdentifier(resource.name) === normalizeIdentifier(inferredControlName)
    ));

    // 常规命名「_控件名_事件中文后缀」已由生成器自动接线（未绑定也参与运行期派发），
    // 不再提示「尚未在设计器中绑定」；命名不匹配常规规则的事件仍按未绑定提示。
    if (controlExists && inferredControlName) {
      const autoWired = currentWindows.some(win => win.controls.some(control => (
        normalizeIdentifier(control.name) === normalizeIdentifier(inferredControlName)
        && getConventionalControlEventBindings(control.type, control.name).some(candidate => (
          normalizeIdentifier(candidate.handlerName) === normalizeIdentifier(event.handlerName)
        ))
      )));
      if (autoWired) return;
    }

    hints.push({
      status: controlExists || !inferredControlName ? 'unbound-source' : 'missing-control',
      line: event.line,
      handlerName: event.handlerName,
      className: event.className,
      controlName: inferredControlName,
      windowId: windowMatch?.id,
      message: controlExists
        ? `源码事件 ${event.handlerName} 尚未在设计器中绑定。`
        : `源码事件 ${event.handlerName} 指向的控件不存在。`,
      suggestion: controlExists ? '请在设计器事件面板绑定该处理器。' : '请检查控件名称，或在设计器中创建对应控件。'
    });
  });

  expectedBindings.forEach(binding => {
    if (sourceEventMap.has(normalizeIdentifier(binding.handlerName))) return;
    const windowEventDefinition = getWindowEventDefinition(binding.eventName || '');
    if (windowEventDefinition && sourceEvents.some(event => {
      const sourceWindow = findWindowEventMatch(event.handlerName, event.className, currentWindows);
      if (!sourceWindow || sourceWindow.id !== binding.windowId) return false;
      const normalizedHandler = normalizeIdentifier(event.handlerName);
      return [windowEventDefinition.name, windowEventDefinition.label, windowEventDefinition.handlerSuffix]
        .map(alias => normalizeIdentifier(alias))
        .some(alias => normalizedHandler === alias || normalizedHandler.endsWith(`_${alias}`));
    })) return;
    hints.push({
      status: 'missing-source',
      line: classInsertionLineByName.get(normalizeIdentifier(binding.className)) || fallbackDiagnosticLine,
      handlerName: binding.handlerName,
      className: binding.className,
      controlName: binding.controlName,
      controlId: binding.controlId,
      eventName: binding.eventName,
      windowId: binding.windowId,
      message: `设计器已绑定 ${binding.handlerName}，但源码中缺少对应事件。`,
      suggestion: `请生成或补全 ${KEYWORD.event} ${binding.handlerName}()。`
    });
  });

  return hints.map(enrichDesignerBindingHint);
}

function enrichDesignerBindingHint(hint: LingCppDesignerBindingHint): LingCppDesignerBindingHint {
  if (hint.displayText && hint.detailText && hint.actionKind) return hint;

  const displayText = hint.displayText || displayTextForBinding(hint);
  return {
    ...hint,
    displayText,
    detailText: hint.detailText || detailTextForBinding(hint),
    actionKind: hint.actionKind || actionKindForBinding(hint.status),
    targetLine: hint.targetLine || hint.line,
    targetControlId: hint.targetControlId || hint.controlId
  };
}

function displayTextForBinding(hint: LingCppDesignerBindingHint): string {
  if (hint.status === 'bound' && hint.eventName === 'Window') {
    return `窗口事件：${eventNameLabel(hint.handlerName)}`;
  }
  if (hint.status === 'bound') {
    return `已绑定：${hint.controlName || hint.className || '窗口'} / ${eventNameLabel(hint.eventName || hint.handlerName)}`;
  }
  if (hint.status === 'missing-source') {
    return `待生成：${hint.controlName || hint.className || '事件'} / ${eventNameLabel(hint.eventName || hint.handlerName)}`;
  }
  if (hint.status === 'missing-control') {
    return `控件不存在：${hint.controlName || hint.handlerName}`;
  }
  return `未绑定：${eventNameLabel(hint.handlerName)}`;
}

function detailTextForBinding(hint: LingCppDesignerBindingHint): string {
  if (hint.status === 'bound') return `处理器：${hint.handlerName}`;
  if (hint.status === 'missing-source') return '设计器已有绑定，但当前源码缺少事件函数。';
  if (hint.status === 'missing-control') return '事件名中的控件无法在当前设计器窗口中找到。';
  return '源码中有事件，但设计器尚未引用。';
}

function actionKindForBinding(status: LingCppDesignerBindingHint['status']): LingCppQuickAction['kind'] {
  if (status === 'missing-source') return 'generate-event';
  if (status === 'unbound-source') return 'bind-designer-event';
  if (status === 'missing-control') return 'rename-handler';
  return 'reveal-designer';
}

function actionLabelForBinding(status: LingCppDesignerBindingHint['status']): string {
  return actionLabelForKind(actionKindForBinding(status));
}

function actionLabelForKind(kind: LingCppQuickAction['kind']): string {
  if (kind === 'generate-event') return '生成事件函数';
  if (kind === 'bind-designer-event') return '绑定到控件事件';
  if (kind === 'rename-handler') return '重命名事件处理器';
  if (kind === 'reveal-designer') return '跳转设计器';
  return '查看';
}

function problemMessageForBinding(binding: LingCppDesignerBindingHint): string {
  if (binding.status === 'missing-source') {
    return `设计器已绑定 ${binding.handlerName}，但源码中缺少对应事件。`;
  }
  if (binding.status === 'missing-control') {
    return `源码事件 ${binding.handlerName} 指向的控件不存在。`;
  }
  if (binding.status === 'unbound-source') {
    return `源码事件 ${binding.handlerName} 尚未绑定到设计器事件。`;
  }
  return binding.message;
}

function problemSuggestionForBinding(binding: LingCppDesignerBindingHint): string {
  if (binding.status === 'missing-source') return `生成或补全 ${KEYWORD.event} ${binding.handlerName}()。`;
  if (binding.status === 'missing-control') return '检查控件名称，或在设计器中创建对应控件。';
  if (binding.status === 'unbound-source') return '在设计器事件面板绑定该处理器。';
  return binding.suggestion;
}

function eventNameLabel(value: string): string {
  const registered = getWindowEventDefinition(value);
  if (registered) return registered.label;
  const raw = value.replace(/^_+/u, '');
  const parts = raw.split('_').filter(Boolean);
  const last = parts[parts.length - 1] || raw;
  const normalized = last.replace(/^被/u, '');
  const labels: Record<string, string> = {
    Click: '单击',
    DoubleClick: '双击',
    Created: '创建完毕',
    创建完毕: '创建完毕',
    被单击: '单击',
    单击: '单击',
    被双击: '双击',
    内容被改变: '内容改变',
    获得焦点: '获得焦点',
    鼠标被按下: '鼠标按下',
    被选中: '选中'
  };
  return labels[last] || labels[normalized] || normalized || value;
}

function normalizeWindowEventType(value: string): string {
  const compact = normalizeIdentifier(value)
    .replace(/［/gu, '[')
    .replace(/］/gu, ']');
  const arraySuffix = compact.endsWith('[]') ? '[]' : '';
  const base = arraySuffix ? compact.slice(0, -2) : compact;
  const aliases: Record<string, string> = {
    文本: '文本型',
    文本型: '文本型',
    字符串: '文本型',
    字符串型: '文本型',
    整数: '整数型',
    整数型: '整数型',
    逻辑: '逻辑型',
    逻辑型: '逻辑型',
    布尔: '逻辑型',
    布尔型: '逻辑型'
  };
  return `${aliases[base] || base}${arraySuffix}`;
}

function getModuleDesignerEventDiagnostics(
  program: LingCppProgram,
  windows: readonly LingWindowModel[],
  moduleContext?: LingCppModuleContext
): LingCppDiagnostic[] {
  const modules = moduleContext?.enabledModules || [];
  if (modules.length === 0) return [];
  const diagnostics: LingCppDiagnostic[] = [];

  windows.forEach(win => {
    const windowClass = program.classes.find(cls => normalizeIdentifier(cls.name) === normalizeIdentifier(win.className));
    const methods = windowClass?.methods || program.classes.flatMap(cls => cls.methods);
    win.controls.forEach(control => {
      Object.entries(control.events || {}).forEach(([eventName, handlerName]) => {
        const normalizedHandler = handlerName.trim();
        if (!normalizedHandler) return;
        const event = resolveModuleDesignerEvent(modules, control.designerType, eventName);
        if (!event) return;
        const method = methods.find(candidate => candidate.kind === 'event'
          && normalizeIdentifier(candidate.name) === normalizeIdentifier(normalizedHandler));
        if (!method) return;

        const expectedParameters = event.parameters || [];
        const actualParameters = method.parameters;
        const matchesExpected = actualParameters.length === expectedParameters.length
          && expectedParameters.every((expected, index) => normalizeWindowEventType(
            getModuleDesignerEventParameterType(expected.type)
          ) === normalizeWindowEventType(actualParameters[index]?.type || ''));
        // 已生成的旧项目允许继续使用零参数处理器，重新从设计器打开时会安全升级签名。
        if (actualParameters.length === 0 && expectedParameters.length > 0) return;
        if (matchesExpected) return;

        const parameterText = formatModuleDesignerEventParameters(expectedParameters);
        const expectedSignature = `事件 ${method.name}(${parameterText})`;
        diagnostics.push({
          id: `lingcpp-module-designer-event-parameters-${control.id}-${event.name}-${method.line}`,
          line: method.line,
          level: 'error',
          message: `模块控件 ${control.name} 的${event.label}事件参数与 ${event.name} 契约不匹配。`,
          codeSnippet: method.name,
          suggestion: `请改为 ${expectedSignature}。`
        });
      });
    });
  });

  return diagnostics;
}

function getDesignerCompletionItems(
  source: string,
  designerProject?: LingWindowProject,
  moduleContext?: LingCppModuleContext
): LingCppCompletionItem[] {
  if (!designerProject) return [];
  return selectDesignerWindows(designerProject, source).flatMap(win => {
    const windowItems: LingCppCompletionItem[] = WINDOW_EVENT_DEFINITIONS.map(definition => {
      const handlerName = win.events?.[definition.name]?.trim() || getWindowEventHandlerName(win.className, definition.name);
      const parameterText = formatWindowEventParameters(definition.name);
      const signature = `事件 ${handlerName}(${parameterText})`;
      return {
        label: `${win.title || win.className} ${definition.label}事件`,
        kind: 'event',
        insertText: `${signature}\n    调试输出("窗口${definition.handlerSuffix}")\n    $0`,
        detail: `设计器窗口事件 · ${definition.category}`,
        documentation: `窗口：${win.title || win.className}\n事件：${definition.label} (${definition.name})\n${definition.description}${parameterText ? `\n参数：${parameterText}` : ''}`,
        aliases: [definition.name, definition.label, definition.handlerSuffix, 'WindowEvent'],
        pinyin: ['ckcjsj', 'cksj'],
        example: signature,
        category: 'designer',
        audienceText: definition.description,
        isSnippet: true
      };
    });

    const controlItems = win.controls.flatMap(control => {
      return getDesignerControlEventEntries(control, moduleContext).map(({ eventName, eventLabel, handlerName, parameters, starterStatements }) => {
        const parameterText = formatModuleDesignerEventParameters(parameters);
        const signature = `事件 ${handlerName}(${parameterText})`;
        const body = [...starterStatements, '$0'].map(statement => `    ${statement}`).join('\n');
        return {
          label: `${control.name} ${eventLabel}事件`,
          kind: 'event' as const,
          insertText: `${signature}\n${body}`,
          detail: `设计器控件：${control.name}`,
          documentation: `控件：${control.name}\n事件：${eventLabel}\n处理器：${handlerName}${parameterText ? `\n参数：${parameterText}` : ''}`,
          aliases: [control.name, handlerName, eventName, eventLabel, '控件事件'],
          pinyin: ['kjsj'],
          example: signature,
          category: 'designer' as const,
          audienceText: `用户操作 ${control.name} 后执行`,
          isSnippet: true
        };
      });
    });

    return [...windowItems, ...getDesignerControlCompletionItemsForWindow(win, moduleContext), ...controlItems];
  });
}

export function getLingCppDesignerControlCompletions(
  source: string,
  designerProject?: LingWindowProject,
  moduleContext?: LingCppModuleContext
): LingCppCompletionItem[] {
  if (!designerProject) return [];
  return selectDesignerWindows(designerProject, source)
    .flatMap(win => getDesignerControlCompletionItemsForWindow(win, moduleContext));
}

function getDesignerControlCompletionItemsForWindow(
  win: LingWindowModel,
  moduleContext?: LingCppModuleContext
): LingCppCompletionCatalogItem[] {
  return win.controls.flatMap(control => {
    const detail = `设计器控件 · ${control.type}`;
    const items: LingCppCompletionCatalogItem[] = [
      createLingCppCatalogItem({
        label: control.name,
        kind: 'type',
        insertText: control.name,
        detail,
        documentation: `窗口：${win.title || win.className}\n控件：${control.name}\n类型：${control.type}`,
        aliases: [control.type, '控件', '组件'],
        category: 'designer',
        source: 'designer',
        sortRank: 10
      }),
      createLingCppCatalogItem({
        label: `${control.name}.内容`,
        kind: 'snippet',
        insertText: `${control.name}.内容`,
        detail: `${detail} · 读取当前文本`,
        documentation: `读取设计器控件“${control.name}”的当前文本；等价于 控件_取文本(${control.name})。`,
        aliases: [control.name, `${control.name}.文字`, '内容', '文字', '取文本'],
        category: 'designer',
        source: 'designer',
        sortRank: 10
      })
    ];
    if (['ListBox', 'ComboBox', 'ComboBoxEx', 'ListView', 'TabControl'].includes(control.type)) {
      items.push(createLingCppCatalogItem({
        label: `${control.name}.设置选择项`,
        kind: 'snippet',
        insertText: `${control.name}.设置选择项($1)`,
        detail: `${detail} · 按从 0 开始的索引切换选择项`,
        signature: `${control.name}.设置选择项(索引)`,
        returnType: '逻辑型',
        documentation: `设置设计器控件“${control.name}”的选择项；等价于 控件_设置选择项(${control.name}, 索引)。`,
        aliases: [control.name, '设置选择项', '切换选项卡', '选择页面'],
        category: 'designer',
        source: 'designer',
        sortRank: 10,
        isSnippet: true
      }));
    }
    getDesignerControlCommandCompletions(control).forEach(command => {
      items.push(createLingCppCatalogItem({
        label: `${control.name}.${command.methodName}`,
        kind: 'function',
        insertText: command.insertText,
        detail: `${detail} · ${command.description}`,
        documentation: `${command.description}\n将生成可确定性转换为 C++ 的命令：${command.commandName}。`,
        aliases: [control.name, control.type, command.methodName, command.commandName],
        category: 'designer',
        source: 'designer',
        sortRank: 10,
        isSnippet: command.insertText.includes('$')
      }));
    });
    getDesignerControlEventEntries(control, moduleContext).forEach(({ eventName, eventLabel, handlerName, parameters }) => {
      const parameterPlaceholders = parameters.map((_, index) => `$${index + 1}`).join(', ');
      // 设计器未绑定时：常规命名（生成器自动接线）与非常规命名的提示措辞不同，不能都写「尚未绑定」。
      const conventionalAutoWired = !control.events?.[eventName]?.trim()
        && getConventionalControlEventBindings(control.type, control.name)
          .some(candidate => candidate.eventName === eventName && candidate.handlerName === handlerName);
      items.push(createLingCppCatalogItem({
        label: `${control.name}.${eventLabel}事件`,
        kind: 'event',
        insertText: `${handlerName}(${parameterPlaceholders})`,
        detail: `${detail} · ${eventLabel}事件处理器${control.events?.[eventName]?.trim() ? '' : conventionalAutoWired ? '（源码定义后自动接线）' : '（尚未绑定）'}`,
        documentation: `控件事件：${eventLabel} (${eventName})\n处理器：${handlerName}\n可在设计器事件面板绑定；候选可用于调用对应处理器。`,
        aliases: [control.name, control.type, eventName, eventLabel, handlerName, '控件事件'],
        category: 'designer',
        source: 'designer',
        sortRank: 11,
        isSnippet: parameters.length > 0
      }));
    });
    return items;
  });
}

export interface DesignerControlCommandCompletion {
  methodName: string;
  commandName: string;
  insertText: string;
  description: string;
}

function getDesignerControlEventEntries(
  control: LingWindowModel['controls'][number],
  moduleContext?: LingCppModuleContext
) {
  const moduleEvents = getModuleDesignerEvents(moduleContext?.enabledModules || [], control.designerType);
  const definition = getWin32ControlDefinition(control.type);
  const registered = moduleEvents.length > 0
    ? moduleEvents.map(event => ({
      eventName: event.name,
      eventLabel: event.label,
      handlerName: [event.name, ...(event.aliases || [])]
        .map(name => control.events?.[name]?.trim())
        .find(Boolean) || event.handlerPattern.replace('{controlName}', control.name),
      parameters: event.parameters || [],
      starterStatements: event.starterStatements || []
    }))
    : (definition?.events || []).map(event => ({
      eventName: event.name,
      eventLabel: event.label,
      handlerName: control.events?.[event.name]?.trim() || `_${control.name}_${event.handlerSuffix}`,
      parameters: [],
      starterStatements: []
    }));
  const registeredNames = new Set(moduleEvents.length > 0
    ? moduleEvents.flatMap(event => [event.name, ...(event.aliases || [])])
    : registered.map(event => event.eventName));
  const custom = Object.entries(control.events || {})
    .filter(([eventName, handlerName]) => !registeredNames.has(eventName) && handlerName.trim())
    .map(([eventName, handlerName]) => ({
      eventName,
      eventLabel: eventNameLabel(eventName),
      handlerName: handlerName.trim(),
      parameters: [],
      starterStatements: []
    }));
  return [...registered, ...custom];
}

export function getDesignerControlCommandCompletions(
  control: LingWindowModel['controls'][number]
): DesignerControlCommandCompletion[] {
  const name = control.name;
  const command = (
    methodName: string,
    commandName: string,
    argumentsText: string,
    description: string
  ): DesignerControlCommandCompletion => ({
    methodName,
    commandName,
    // 首参数是 controlRef，按契约必须插裸控件名；带引号会触发 lingcpp-control-reference-quoted 阻断。
    insertText: `${commandName}(${name}${argumentsText ? `, ${argumentsText}` : ''})`,
    description
  });
  const commands = [
    command('设置内容', '控件_设置文本', '"$1"', '设置控件显示文本'),
    command('取内容', '控件_取文本', '', '读取控件当前文本'),
    command('设置启用', '控件_设置启用', '真', '启用或禁用控件'),
    command('设置可见', '控件_设置可见', '真', '显示或隐藏控件')
  ];
  if (['Button', 'CheckBox', 'RadioButton'].includes(control.type)) {
    commands.push(
      command('设置勾选', '控件_设置勾选', '真', '设置控件勾选或按下状态'),
      command('取勾选', '控件_取勾选', '', '读取控件勾选或按下状态')
    );
  }
  if (['ProgressBar', 'ScrollBar', 'TrackBar', 'UpDown', 'FlatScrollBar'].includes(control.type)) {
    commands.push(
      command('设置数值', '控件_设置数值', '$1', '设置控件当前数值'),
      command('取数值', '控件_取数值', '', '读取控件当前数值')
    );
  }
  if (control.type === 'Image') {
    commands.push({
      methodName: '设置图片',
      commandName: '控件_设置图片',
      insertText: `${name}.设置图片("$1")`,
      description: '从项目资源相对路径或本地完整路径加载图片；空路径会清空图片'
    });
  }
  if (control.type === 'VideoPlayer') {
    commands.push(
      command('设置文件', '视频播放器_设置文件', '"$1"', '切换 MP4、WMV 等本地视频文件'),
      command('播放', '视频播放器_播放', '', '播放或继续播放视频'),
      command('暂停', '视频播放器_暂停', '', '暂停视频'),
      command('停止', '视频播放器_停止', '', '停止视频'),
      command('设置音量', '视频播放器_设置音量', '100', '设置 0～100 的播放音量'),
      command('取状态', '视频播放器_取状态', '', '读取 Media Foundation 播放状态')
    );
  }
  if (control.type === 'ColorPicker') {
    commands.push(
      command('打开选择窗口', '颜色选择器_打开', '', '打开 LingBuilder 现代原生颜色选择窗口；控件不可视时仍可调用'),
      command('设置颜色', '颜色选择器_置颜色', '$1', '设置当前 COLORREF 颜色'),
      command('取颜色', '颜色选择器_取颜色', '', '读取当前 COLORREF 颜色')
    );
  }
  if (['ListBox', 'ComboBox', 'ComboBoxEx', 'ListView', 'TabControl'].includes(control.type)) {
    commands.push(command('取选择项', '控件_取选择项', '', '读取当前选择项索引'));
  }
  if (['ListBox', 'ComboBox', 'ComboBoxEx'].includes(control.type)) {
    commands.push(command('添加项目', '控件_添加项目', '"$1"', '追加一个文本项目'));
  }
  if (['ListBox', 'ComboBox', 'ComboBoxEx', 'ListView', 'TreeView', 'TabControl'].includes(control.type)) {
    commands.push(command('清空项目', '控件_清空项目', '', '清空控件中的项目'));
  }
  if (control.type === 'ListView') {
    const listViewColumnCount = Array.isArray(control.properties?.columns)
      ? Math.max(1, control.properties.columns.length)
      : 1;
    const structuredRowArguments = Array.from(
      { length: listViewColumnCount },
      (_item, index) => `"$${index + 1}"`
    ).join(', ');
    const structuredRow = `列表视图_创建行(${structuredRowArguments})`;
    commands.push(
      command('添加行', '列表视图_添加行', structuredRow, '按当前列数追加类型化单元格数组'),
      command('插入行', '列表视图_插入行', `0, ${structuredRow}`, '在零基行索引插入类型化单元格数组'),
      command('删除行', '列表视图_删除行', '0', '删除零基行索引'),
      command('设置单元格', '列表视图_设置单元格', '0, 0, "$1"', '设置零基行列单元格'),
      command('取单元格', '列表视图_取单元格', '0, 0', '读取零基行列单元格'),
      command('取行数', '列表视图_取行数', '', '读取当前数据行数'),
      command('批量添加行', '列表视图_批量添加行', `列表视图_创建行集合(${structuredRow})`, '批量追加类型化行集合'),
      command('开始批量更新', '列表视图_开始批量更新', '', '暂停重绘'),
      command('结束批量更新', '列表视图_结束批量更新', '', '恢复重绘'),
      command('排序', '列表视图_排序', '0, 真', '按列文本稳定排序'),
      command('取最后单击列', '列表视图_取最后单击列', '', '读取最近表头单击列'),
      command('取虚拟模式', '列表视图_取虚拟模式', '', '判断是否启用 LVS_OWNERDATA'),
      command('设置虚拟行数', '列表视图_设置虚拟行数', '15000', '设置虚拟列表总行数'),
      command('设置虚拟行', '列表视图_设置虚拟行', `0, ${structuredRow}`, '设置虚拟列表指定类型化行'),
      ...LIST_VIEW_ADVANCED_API.map(item => command(item.memberName, item.name, item.memberArgs, item.description))
    );
  }
  if (control.type === 'DataGrid') {
    commands.push(...DATA_GRID_API.map(item => command(item.memberName, item.name, item.memberArgs, item.description)));
  }
  if (control.type === 'TreeView') {
    commands.push(command('添加节点', '树形框_添加节点', '"$1", "$2"', '向根级或指定父节点追加节点'));
  }
  if (control.type === 'TabControl') {
    commands.push(
      command('添加页', '选项卡_添加页', '"$1"', '追加一个标签页'),
      command('设置隐藏表头', '选项卡_设置隐藏表头', '真', '运行时隐藏或显示标签表头'),
      command('隐藏表头', '选项卡_设置隐藏表头', '真', '立即隐藏标签表头'),
      command('显示表头', '选项卡_设置隐藏表头', '假', '立即显示标签表头'),
      command('取隐藏表头', '选项卡_取隐藏表头', '', '读取标签表头是否隐藏')
    );
  }
  return commands;
}

function getOpenWindowTargetCompletionItems(
  context: LingCppCompletionContext,
  designerProject?: LingWindowProject
): LingCppCompletionItem[] | undefined {
  const linePrefix = getLinePrefixBeforeColumn(context.source, context.line, context.column);
  // 引号形态（打开窗口("自）与裸窗口名形态（打开窗口(自）都出窗口清单；
  // 运行期两种形态等价，裸名与控件引用书写契约一致。
  if (!/(?:^|\s)(?:打开窗口|窗口_打开|载入窗口|载入新窗口)\s*[（(]\s*(?:["“][^"”\n]*|[\p{L}\p{N}_]*)$/u.test(linePrefix)) {
    return undefined;
  }
  if (!designerProject) return [];

  const items = designerProject.windows.flatMap(window => {
    const title = (window.title || '').trim();
    const className = (window.className || '').trim();
    const fileName = (window.fileName || '').trim();
    const aliases = [title, className, fileName, '窗口', '窗体', '打开窗口'].filter(Boolean);
    const completions: LingCppCompletionItem[] = [];

    if (title) {
      completions.push({
        label: title,
        kind: 'type',
        insertText: title,
        detail: className ? `窗口标题 · 类名 ${className}` : '窗口标题',
        documentation: `窗口标题：${title}${className ? `\n类名：${className}` : ''}${fileName ? `\n设计文件：${fileName}` : ''}`,
        aliases,
        category: 'designer',
        audienceText: '可传给 打开窗口(...) 的目标窗口标题'
      });
    }

    if (className && className !== title) {
      completions.push({
        label: className,
        kind: 'type',
        insertText: className,
        detail: title ? `窗口类名 · 标题 ${title}` : '窗口类名',
        documentation: `窗口类名：${className}${title ? `\n标题：${title}` : ''}${fileName ? `\n设计文件：${fileName}` : ''}`,
        aliases,
        category: 'designer',
        audienceText: '可传给 打开窗口(...) 的目标窗口类名'
      });
    }

    return completions;
  });

  return Array.from(new Map(items.map(item => [`${item.kind}:${item.label}:${item.insertText}`, item])).values());
}

function getOpenWindowPlacementCompletionItems(
  context: LingCppCompletionContext
): LingCppCompletionItem[] | undefined {
  const linePrefix = getLinePrefixBeforeColumn(context.source, context.line, context.column);
  if (!/(?:^|\s)(?:打开窗口|窗口_打开|载入窗口|载入新窗口)\s*[（(]\s*(?:L)?["“][^"”\n]*["”]\s*[,，]\s*(?:(?:L)?["“][^"”\n]*|[\w\u4e00-\u9fa5-]*)$/u.test(linePrefix)) {
    return undefined;
  }

  return [
    ['居中', '屏幕工作区居中显示'],
    ['左上角', '贴近屏幕工作区左上角显示'],
    ['右上角', '贴近屏幕工作区右上角显示'],
    ['左下角', '贴近屏幕工作区左下角显示'],
    ['右下角', '贴近屏幕工作区右下角显示'],
    ['自定义坐标', '配合第三、第四参数指定屏幕坐标，例如 打开窗口("关于窗体", "自定义坐标", 120, 80)']
  ].map(([label, detail]) => ({
    label,
    kind: 'keyword' as const,
    insertText: label,
    detail,
    documentation: detail,
    aliases: [label, '打开位置', '窗口位置', 'position', 'placement'],
    category: 'keyword' as const,
    audienceText: '可作为 打开窗口(...) 的第二个打开位置参数'
  }));
}

function getLinePrefixBeforeColumn(source: string, line: number, column: number): string {
  const lines = splitLines(source);
  const lineText = lines[Math.max(0, line - 1)] || '';
  return lineText.slice(0, Math.max(0, column - 1));
}

export interface LingCppWindowTargetReferenceRange {
  name: string;
  windowId: string;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}

const OPEN_WINDOW_TARGET_SCAN_PATTERN = /(?:^|[^\p{L}\p{N}_])(?:打开窗口|窗口_打开|载入窗口|载入新窗口)[ \t]*[（(][ \t]*([\p{L}\p{N}_]+)/gu;

/**
 * 扫描 打开窗口/窗口_打开/载入窗口/载入新窗口 首参的「裸窗口名」引用（不带引号形态）。
 * 运行期按「窗口标题或类名」匹配（生成 C++ 的 WindowSpecMatchesName），这里用同一口径：
 * 命中设计器任一窗口的类名/标题才算已解析引用，供 Monaco 语义着色与新手编辑器共享，
 * 未命中的名字保持普通标识符颜色，不给假着色。仅识别命令与目标同行的单行调用形态。
 */
export function getLingCppWindowTargetReferences(
  source: string,
  project?: LingWindowProject
): LingCppWindowTargetReferenceRange[] {
  if (!project || project.windows.length === 0) return [];
  const windowIdsByName = new Map<string, string>();
  project.windows.forEach(window => {
    const className = (window.className || '').trim();
    const title = (window.title || '').trim();
    if (className && !windowIdsByName.has(className)) windowIdsByName.set(className, window.id);
    if (title && !windowIdsByName.has(title)) windowIdsByName.set(title, window.id);
  });
  if (windowIdsByName.size === 0) return [];

  const lines = source.split(/\r?\n/u);
  const opaqueLines = collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(lines), lines.length);
  const references: LingCppWindowTargetReferenceRange[] = [];
  lines.forEach((line, lineIndex) => {
    const lineNumber = lineIndex + 1;
    if (opaqueLines.has(lineNumber)) return;
    const { code } = splitLingCppLineComment(line);
    if (!code.trim() || code.trimStart().startsWith('@')) return;
    const literalRegions = collectLingCppStringLiteralRegions(code);
    const insideLiteral = (offset: number) => literalRegions.some(region => offset >= region.start && offset < region.end);
    OPEN_WINDOW_TARGET_SCAN_PATTERN.lastIndex = 0;
    for (let match = OPEN_WINDOW_TARGET_SCAN_PATTERN.exec(code); match; match = OPEN_WINDOW_TARGET_SCAN_PATTERN.exec(code)) {
      const name = match[1];
      if (!name) continue;
      const nameStart = match.index + match[0].length - name.length;
      if (insideLiteral(nameStart)) continue;
      const windowId = windowIdsByName.get(name);
      if (!windowId) continue;
      references.push({
        name,
        windowId,
        startLine: lineNumber,
        startColumn: nameStart + 1,
        endLine: lineNumber,
        endColumn: nameStart + 1 + name.length
      });
    }
  });
  return references;
}

function memberNote(type: string, name: string): string {
  if (/按钮|鎸夐挳|Button/u.test(type)) return `${name} 是一个可以被点击的按钮控件`;
  if (/标签|鏍囩|Label/u.test(type)) return `${name} 用来显示说明文字`;
  if (/文本|鏂囨湰|Text/u.test(type)) return `${name} 保存一段文本`;
  return '类里面保存的数据或控件';
}

function noteBeforeLine(lines: string[], lineNumber: number): string | undefined {
  for (let index = lineNumber - 2; index >= 0; index -= 1) {
    const trimmed = (lines[index] || '').trim();
    if (trimmed.startsWith('// 参数备注')) continue;
    if (trimmed.startsWith('//')) return trimmed.replace(/^\/\/\s?/u, '').trim() || undefined;
    if (trimmed.startsWith('注释 ')) return trimmed.slice('注释'.length).trim() || undefined;
    break;
  }
  return undefined;
}

function formatParameterList(parameters: LingCppMethod['parameters']): string {
  return parameters
    .map(parameter => {
      const declaration = `${parameter.type} ${parameter.name}`.trim();
      return parameter.defaultValue?.trim() ? `${declaration} = ${parameter.defaultValue.trim()}` : declaration;
    })
    .join('，');
}

function bindingStatusText(status?: LingCppDesignerBindingHint['status']): string {
  if (status === 'bound') return '已绑定';
  if (status === 'missing-source') return '缺少源码';
  if (status === 'missing-control') return '缺少控件';
  if (status === 'unbound-source') return '未绑定';
  return '源码事件';
}

function groupOrder(group: LingCppStructuredReadingRow['group']): number {
  const order: Record<LingCppStructuredReadingRow['group'], number> = {
    declaration: 0,
    package: 0,
    global: 1,
    class: 2,
    member: 3,
    local: 4,
    method: 5,
    constructor: 5,
    event: 6,
    parameter: 7,
    note: 8
  };
  return order[group] ?? 99;
}

function eventNote(kind: LingCppReadableBlockKind, subject: string): string {
  if (kind === 'window-event') return `${subject} 的窗口生命周期事件`;
  if (kind === 'control-event') return `用户操作 ${subject} 后执行`;
  if (kind === 'menu-event') return `用户选择菜单项后执行`;
  return '自定义事件逻辑';
}

function getSemanticFoldingRanges(source: string): LingCppFoldingRange[] {
  const parsed = parseLingCpp(source);
  const ranges: LingCppFoldingRange[] = [];
  parsed.program.classes.forEach(cls => {
    if (cls.members.length > 1) {
      const lines = cls.members.map(member => member.line);
      ranges.push({ startLine: Math.min(...lines), endLine: Math.max(...lines), kind: 'region' });
    }
  });
  parsed.program.dataTypes.forEach(dataType => {
    const endLine = dataType.endLine || dataType.line;
    if (endLine > dataType.line) ranges.push({ startLine: dataType.line, endLine, kind: 'region' });
  });
  return ranges;
}

function dedupeFoldingRanges(ranges: LingCppFoldingRange[]): LingCppFoldingRange[] {
  const seen = new Set<string>();
  return ranges.filter(range => {
    const key = `${range.startLine}:${range.endLine}:${range.kind || ''}`;
    if (range.endLine <= range.startLine || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function readableBlockKind(method: LingCppMethod, binding?: LingCppDesignerBindingHint): LingCppReadableBlockKind {
  if (method.kind === 'constructor') return 'constructor';
  if (method.kind === 'destructor') return 'destructor';
  if (method.kind !== 'event') return 'method';
  if (binding?.eventName === 'Window' || Boolean(binding?.eventName && getWindowEventDefinition(binding.eventName))) return 'window-event';
  if (binding?.controlId) return 'control-event';
  if (binding?.eventName?.startsWith('Item_')) return 'menu-event';
  const readable = getReadableEventName(method.name);
  if (/菜单|选中|选择|Item_/u.test(readable.eventLabel) || /菜单|Item_/u.test(method.name)) return 'menu-event';
  if (/创建完毕|窗口|Created|Window/u.test(readable.eventLabel) || readable.subject === method.name.replace(/^_+/u, '')) return 'window-event';
  return binding?.status === 'missing-control' || binding?.status === 'unbound-source' ? 'control-event' : 'custom-event';
}

function summarizeReadableActions(statements: LingCppStatement[]): LingCppReadableActionSummary[] {
  return statements
    .map(statement => {
      const text = statement.text.trim();
      if (!text) return undefined;
      const kind = actionKindFromLine(text);
      if (!kind) return undefined;
      return {
        kind,
        label: actionLabelForReadableKind(kind),
        line: statement.line
      };
    })
    .filter((action): action is LingCppReadableActionSummary => Boolean(action));
}

function actionKindFromLine(text: string): LingCppReadableActionSummary['kind'] | undefined {
  if (containsAny(text, ['信息框', '淇℃伅妗'])) return 'message-box';
  if (containsAny(text, ['调试输出', '璋冭瘯杈撳嚭', '输出调试文本'])) return 'debug-output';
  if (containsAny(text, ['结束', '缁撴潫'])) return 'exit-program';
  if (containsAny(text, ['窗口_打开', '绐楀彛_鎵撳紑', '打开窗口'])) return 'open-window';
  if (containsAny(text, ['.文字', '置标题', '缃爣棰', '设置文字', '内容'])) return 'set-control-text';
  return undefined;
}

function containsAny(text: string, needles: string[]): boolean {
  return needles.some(needle => needle && text.includes(needle));
}

function actionLabelForReadableKind(kind: LingCppReadableActionSummary['kind']): string {
  if (kind === 'message-box') return '提示框';
  if (kind === 'debug-output') return '调试输出';
  if (kind === 'exit-program') return '结束程序';
  if (kind === 'set-control-text') return '修改文字';
  if (kind === 'open-window') return '打开窗口';
  return '高级代码';
}

function summarizeActionLabels(actions: LingCppReadableActionSummary[]): string {
  const labels = Array.from(new Set(actions.map(action => action.label)));
  if (labels.length === 0) return '';
  return labels.slice(0, 3).join(' + ') + (labels.length > 3 ? ` + ${labels.length - 3} 项` : '');
}

function summaryForReadableBlockKind(kind: LingCppReadableBlockKind): string {
  if (kind === 'constructor') return '窗口初始化逻辑';
  if (kind === 'destructor') return '窗口关闭前后的清理逻辑';
  if (kind === 'window-event') return '窗口生命周期事件';
  if (kind === 'control-event') return '控件触发后执行';
  if (kind === 'menu-event') return '菜单项触发后执行';
  if (kind === 'method') return '普通函数逻辑';
  return '自定义事件逻辑';
}

function isEventReadableBlock(kind: LingCppReadableBlockKind): boolean {
  return kind === 'window-event' || kind === 'control-event' || kind === 'menu-event' || kind === 'custom-event';
}

function eventKindLabel(kind: LingCppReadableBlockKind): string {
  if (kind === 'window-event') return '窗口事件';
  if (kind === 'control-event') return '控件事件';
  if (kind === 'menu-event') return '菜单事件';
  return '自定义事件';
}

function actionHoverText(kind: LingCppReadableActionSummary['kind']): string {
  if (kind === 'message-box') return '运行到这里会弹出一个提示框。';
  if (kind === 'debug-output') return '运行到这里会向输出面板写入调试文本。';
  if (kind === 'exit-program') return '运行到这里会结束当前程序。';
  if (kind === 'set-control-text') return '运行到这里会修改窗口或控件显示文字。';
  if (kind === 'open-window') return '运行到这里会打开另一个窗口。';
  return '这是一段暂未结构化识别的高级代码。';
}

function findDesignerReadableName(handlerName: string, designerProject?: LingWindowProject): ReadableEventName | undefined {
  if (!designerProject) return undefined;
  const normalized = normalizeIdentifier(handlerName);
  for (const win of designerProject.windows) {
    const menuEntry = Object.entries(win.menuEvents || {}).find(([, handler]) => normalizeIdentifier(handler) === normalized);
    if (menuEntry) {
      const eventLabel = readableEventLabel(menuEntry[0]);
      const subject = win.title || win.className;
      return { rawName: handlerName, subject, eventLabel, displayName: `${subject} · ${eventLabel}` };
    }

    const windowEntry = Object.entries(win.events || {}).find(([, handler]) => normalizeIdentifier(handler) === normalized);
    if (windowEntry) {
      const eventLabel = eventNameLabel(windowEntry[0]);
      const subject = win.title || win.className;
      return { rawName: handlerName, subject, eventLabel, displayName: `${subject} · ${eventLabel}` };
    }

    for (const control of win.controls) {
      const eventEntry = Object.entries(control.events || {}).find(([, handler]) => normalizeIdentifier(handler) === normalized);
      if (eventEntry) {
        const eventLabel = readableEventLabel(eventEntry[0]);
        const subject = control.name || control.content || control.id;
        return { rawName: handlerName, subject, eventLabel, displayName: `${subject} · ${eventLabel}` };
      }
    }

    const windowNames = [win.className, win.title].filter(Boolean).map(value => normalizeIdentifier(value));
    if (windowNames.some(name => normalized.startsWith(name))) {
      const eventLabel = readableEventLabel(inferEventPartFromCompactName(normalized));
      const subject = win.title || win.className;
      return { rawName: handlerName, subject, eventLabel, displayName: `${subject} · ${eventLabel}` };
    }
  }
  return undefined;
}

function inferEventPartFromCompactName(value: string): string {
  const knownEvents = [
    ...WINDOW_EVENT_DEFINITIONS.flatMap(definition => [definition.name, definition.label, definition.handlerSuffix]),
    '鍒涘缓瀹屾瘯', '被单击', '琚崟鍑', '单击', '鍗曞嚮', '被双击', '琚弻鍑', '被选中', '琚€変腑', 'Click', 'DoubleClick', 'Created'
  ];
  return knownEvents.find(eventName => value.includes(eventName)) || value;
}

function readableEventLabel(value: string): string {
  const raw = value.replace(/^_+/u, '').replace(/\(\)\s*$/u, '');
  const registered = WINDOW_EVENT_DEFINITIONS.find(definition => raw === definition.name || raw === definition.label || raw.includes(definition.handlerSuffix));
  if (registered) return registered.label;
  if (/^(Click|被单击|单击|琚崟鍑|鍗曞嚮)$/u.test(raw) || raw.includes('被单击') || raw.includes('琚崟鍑')) return '单击事件';
  if (/^(DoubleClick|被双击|双击|琚弻鍑)$/u.test(raw) || raw.includes('被双击') || raw.includes('琚弻鍑')) return '双击事件';
  if (/^(Created|创建完毕|鍒涘缓瀹屾瘯|Window)$/u.test(raw) || raw.includes('创建完毕') || raw.includes('鍒涘缓瀹屾瘯')) return '创建完毕';
  if (/^(Item_|被选中|选中|选择|琚€変腑)/u.test(raw) || raw.includes('被选中') || raw.includes('琚€変腑')) return '菜单选择';
  if (/内容|鍐呭/u.test(raw)) return '内容改变';
  if (/焦点|鐒︾偣/u.test(raw)) return '焦点事件';
  return raw || '自定义事件';
}

function methodStructuralKind(trimmed: string): string {
  if (startsKeyword(trimmed, KEYWORD.constructor)) return 'constructor';
  if (startsKeyword(trimmed, KEYWORD.destructor)) return 'destructor';
  if (startsKeyword(trimmed, KEYWORD.event)) return 'event';
  return 'method';
}

function getBlockDiagnostics(source: string): LingCppDiagnostic[] {
  const lines = splitLines(source);
  const diagnostics: LingCppDiagnostic[] = [];
  const classStack: Array<{ line: number; text: string }> = [];

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (!trimmed) return;

    if (isClassStart(trimmed)) classStack.push({ line: lineNumber, text: line });

    if (isClassEnd(trimmed) && !classStack.pop()) {
      diagnostics.push(createDiagnostic('warning', lineNumber, line, '多余的类结束语句。', `删除多余的 ${KEYWORD.classEnd}。`));
    }
  });

  classStack.forEach(item => {
    diagnostics.push(createDiagnostic('error', item.line, item.text, '类声明缺少结束语句。', `在类末尾添加 ${KEYWORD.classEnd}。`));
  });

  return diagnostics;
}


/** 模块公开类型按 cppType 归入基础类别：句柄/整数类允许 0 哨兵初始化与整数互比。 */
function buildModuleTypeCategories(moduleContext?: LingCppModuleContext): LingCppModuleTypeCategories {
  const categories = new Map<string, string>();


  for (const module of moduleContext?.enabledModules || []) {
    for (const type of module.manifest.contributes?.types || []) {
      const cpp = (type.cppType || '').toLowerCase();
      // 容器 cppType（std::vector<...>）不参与标量类别：字节集等名称按 lingCppTypeCategory
      // 的名称规则归类（字节集→bytes），否则 unsigned 会把 字节集 误分成 integer。
      if (cpp.includes('vector')) continue;
      let category: string | undefined;
      if (/(?:long long|long|int|unsigned)/.test(cpp)) category = 'integer';
      else if (/(?:double|float)/.test(cpp)) category = 'decimal';
      else if (/bool/.test(cpp)) category = 'bool';
      else if (/wstring|wchar_t\*/.test(cpp)) category = 'text';
      if (category && !categories.has(normalizeIdentifier(type.name))) {
        categories.set(normalizeIdentifier(type.name), category);
      }
    }
  }
  return categories;
}

function getUnknownDeclaredTypeDiagnostics(
  program: LingCppProgram,
  moduleContext?: LingCppModuleContext,
  projectTypes?: LingCppProjectTypeContext
): LingCppDiagnostic[] {
  const known = new Set([
    ...LING_CPP_TYPES.map(normalizeIdentifier),
    ...getProjectDataTypeNames(projectTypes).map(normalizeIdentifier),
    ...program.dataTypes.map(dataType => normalizeIdentifier(dataType.name)),
    ...program.classes.map(cls => normalizeIdentifier(cls.name)),
    ...(moduleContext?.enabledModules || []).flatMap(module => (module.manifest.contributes?.types || []).map(type => normalizeIdentifier(type.name))),
    '空', '无'
  ]);
  const diagnostics: LingCppDiagnostic[] = [];
  // 未启用模块的贡献类型索引：报错时直接告知由哪个模块提供、如何启用，
  // 外部 AI 不必再全库检索类型来源。
  const availableModuleTypeOwners = new Map<string, { moduleId: string; moduleName: string }>();
  for (const module of moduleContext?.availableModules || []) {
    for (const type of module.manifest.contributes?.types || []) {
      const key = normalizeIdentifier(type.name);
      if (!availableModuleTypeOwners.has(key)) {
        availableModuleTypeOwners.set(key, { moduleId: module.manifest.id, moduleName: module.manifest.name });
      }
    }
  }
  const check = (type: string, name: string, line: number, position: string) => {
    const itemType = type.replace(/(?:\[\]|［］)$/u, '');
    if (known.has(normalizeIdentifier(itemType)) || /控件|窗体/u.test(itemType)) return;
    const owner = availableModuleTypeOwners.get(normalizeIdentifier(itemType));
    const suggestion = owner
      ? `类型 ${itemType} 由已安装模块「${owner.moduleName}」（${owner.moduleId}）提供：在编辑提案中把该模块追加进 .lingbuilder/projects/<项目ID>/project-modules.json 的 enabledModuleIds（或创建项目时通过 enabledModuleIds 指定），即可用 lingbuilder.module.info 查询该模块命令后直接使用。`
      : '请选择内置类型、已启用模块类型或项目自定义数据类型。';
    diagnostics.push(createDiagnostic('error', line, `${type} ${name}`, `${position} ${name} 使用了未知类型 ${type}。`, suggestion));
  };
  program.globals.forEach(global => check(global.type, global.name, global.line, '项目全局变量'));
  program.classes.forEach(cls => {
    cls.members.forEach(member => check(member.type, member.name, member.line, '程序集变量'));
    cls.methods.forEach(method => {
      check(method.returnType, method.name, method.line, '子程序返回值');
      method.parameters.forEach(parameter => check(parameter.type, parameter.name, method.line, '参数'));
      (method.locals || []).forEach(local => check(local.type, local.name, local.line, local.isConstant ? '局部常量' : '局部变量'));
    });
  });
  program.functionLibraries.forEach(library => library.methods.forEach(method => {
    check(method.returnType, method.name, method.line, '功能库返回值');
    method.parameters.forEach(parameter => check(parameter.type, parameter.name, method.line, '功能库参数'));
    (method.locals || []).forEach(local => check(local.type, local.name, local.line, local.isConstant ? '功能库局部常量' : '功能库局部变量'));
  }));
  return diagnostics;
}

function getVariableDiagnostics(
  classes: LingCppClass[],
  moduleContext?: LingCppModuleContext,
  constants: LingCppConstant[] = [],
  globals: LingCppGlobalVariable[] = [],
  projectTypes?: LingCppProjectTypeContext,
  designerControlNames: ReadonlySet<string> = new Set()
): LingCppDiagnostic[] {
  const moduleTypeCategories = buildModuleTypeCategories(moduleContext);
  const diagnostics: LingCppDiagnostic[] = [];
  const globalTypes = projectSymbolTypes(constants, globals);
  const constantNames = new Set(constants.map(constant => normalizeIdentifier(constant.name)));
  classes.forEach(cls => {
    const memberTypes = new Map(cls.members.map(member => [
      normalizeIdentifier(member.name),
      member.isArray ? `${member.type}[]` : member.type
    ]));
    const methodNames = new Set(cls.methods.map(method => normalizeIdentifier(method.name)));
    cls.members.forEach(member => {
      if (constantNames.has(normalizeIdentifier(member.name))) {
        diagnostics.push(createDiagnostic('error', member.line, member.name, `程序集变量 ${member.name} 不能遮蔽同名项目常量。`, '请修改程序集变量或项目常量的名称。'));
        return;
      }
      if (!globalTypes.has(normalizeIdentifier(member.name))) return;
      diagnostics.push(createDiagnostic('warning', member.line, member.name, `程序集变量 ${member.name} 会遮蔽同名项目全局变量。`, '建议使用不同名称，避免新手模式中混淆变量作用域。'));
    });
    cls.methods.forEach(method => {
      const baseScopeTypes = new Map(globalTypes);
      memberTypes.forEach((type, name) => baseScopeTypes.set(name, type));
      method.parameters.forEach(parameter => {
        const name = normalizeIdentifier(parameter.name);
        if (constantNames.has(name)) diagnostics.push(createDiagnostic('error', method.line, parameter.name, `参数 ${parameter.name} 不能遮蔽同名项目常量。`, '请修改参数或项目常量的名称。'));
        if (globalTypes.has(name)) diagnostics.push(createDiagnostic('warning', method.line, parameter.name, `参数 ${parameter.name} 会遮蔽同名项目全局变量。`, '建议使用不同名称，避免混淆变量作用域。'));
        baseScopeTypes.set(name, parameter.type);
      });
      const orderedLocals = [...(method.locals || [])].sort((left, right) => left.line - right.line);
      const allLocalPositions = new Map(orderedLocals.map(local => [normalizeIdentifier(local.name), local.line]));
      const initializerScopeTypes = new Map(baseScopeTypes);
      orderedLocals.forEach(local => {
        const localLabel = local.isConstant ? '局部常量' : '局部变量';
        if (constantNames.has(normalizeIdentifier(local.name))) diagnostics.push(createDiagnostic('error', local.line, local.name, `${localLabel} ${local.name} 不能遮蔽同名项目常量。`, `请修改${localLabel}或项目常量的名称。`));
        if (globalTypes.has(normalizeIdentifier(local.name))) {
          diagnostics.push(createDiagnostic('warning', local.line, local.name, `${localLabel} ${local.name} 会遮蔽同名项目全局变量。`, '建议使用不同名称，或直接使用已有项目全局变量。'));
        }
        if (local.initialValue) {
          diagnostics.push(...getLocalInitializerReferenceDiagnostics(
            method,
            local,
            initializerScopeTypes,
            allLocalPositions,
            methodNames,
            designerControlNames
          ));
          const declaredType = local.isArray ? `${local.type}[]` : local.type;
          const actualType = inferLingCppExpressionType(local.initialValue, initializerScopeTypes, moduleContext, new Map(), projectTypes);
          if (actualType && !areLingCppTypesCompatible(declaredType, actualType, moduleTypeCategories)) {
            diagnostics.push({
              id: `lingcpp-local-initializer-type-${method.name}-${local.name}-${local.line}`,
              line: local.line,
              level: 'error',
              message: `${localLabel} ${local.name} 的类型是 ${declaredType}，不能使用 ${actualType} 初始化。`,
              codeSnippet: local.initialValue,
              suggestion: `请改用 ${declaredType} 值，或修改局部变量类型。`
            });
          }
        }
        initializerScopeTypes.set(normalizeIdentifier(local.name), local.isArray ? `${local.type}[]` : local.type);
      });

      method.statements.forEach(statement => {
        const scopeTypes = new Map(baseScopeTypes);
        orderedLocals
          .filter(local => local.line < statement.line)
          .forEach(local => scopeTypes.set(normalizeIdentifier(local.name), local.isArray ? `${local.type}[]` : local.type));
        const consecutiveAssignment = parseLingCppConsecutiveAssignmentStatement(statement.text);
        if (consecutiveAssignment) {
          diagnostics.push(...getConsecutiveAssignmentStatementDiagnostics({
            statement,
            rule: consecutiveAssignment,
            methodName: method.name,
            orderedLocals,
            scopeTypes,
            constantNames,
            designerControlNames,
            moduleContext,
            moduleTypeCategories,
            projectTypes
          }));
          return;
        }
        const returnValue = statement.text.trim().match(/^返回(?:\s+|[（(])(.+?)[）)]?\s*;?$/u)?.[1]?.trim();
        if (returnValue) {
          const actualReturnType = inferLingCppExpressionType(returnValue, scopeTypes, moduleContext, new Map(), projectTypes);
          if (actualReturnType && !areLingCppTypesCompatible(method.returnType, actualReturnType, moduleTypeCategories)) {
            diagnostics.push(createDiagnostic(
              'error', statement.line, statement.text,
              `子程序 ${method.name} 必须返回 ${method.returnType}，不能返回 ${actualReturnType}。`,
              `请返回 ${method.returnType} 值，或修改子程序返回类型。`
            ));
          }
          return;
        }
        const statementTextMasked = statement.text.replace(/"(?:\\.|[^"\\])*"|“[^”]*”/gu, '""');
        const readOnlyTarget = statementTextMasked.trim().match(/^([\p{L}_][\p{L}\p{N}_]*)(?:\s*(?:\.\s*[\p{L}_][\p{L}\p{N}_]*|\[[^\]]+\]))*\s*[=＝](?!=)/u);
        if (readOnlyTarget?.[1]) {
          const localConstant = orderedLocals.find(local => (
            local.isConstant
            && local.line < statement.line
            && normalizeIdentifier(local.name) === normalizeIdentifier(readOnlyTarget[1] || '')
          ));
          if (localConstant) {
            diagnostics.push(createDiagnostic('error', statement.line, statement.text, `局部常量 ${localConstant.name} 是只读值，不能重新赋值。`, '请改用普通局部变量保存运行时变化的值。'));
            return;
          }
        }
        // 掩码文本上同时捕获目标链与右部：组2曾在掩码重构时丢失，导致赋值类型检查
        // 长期失效（lingcpp-assignment-type 死代码，tests/lingcpp.test.ts 两条红即此回归）。
        // 目标链允许下标段（a[1] = x / a.b[2] = x），下标一期只允许链尾。
        const assignment = statementTextMasked.trim().match(/^([\p{L}_][\p{L}\p{N}_]*(?:\s*(?:\.\s*[\p{L}_][\p{L}\p{N}_]*|\[[^\]\[]+\]))*)\s*[=＝](?!=)\s*(.+?)\s*;?$/u);
        if (!assignment) return;
        const targetSubscripted = /\[\s*[^\]\[\s][^\]\[]*\]\s*$/u.test(assignment[1] || '');
        const targetPath = (assignment[1] || '').replace(/\s*\[[^\]\[]*\]/gu, '').split(/\s*\.\s*/u).filter(Boolean);
        const targetName = targetPath[0] || '';
        if (targetPath.length === 1 && targetName === '当前窗口') {
          diagnostics.push(createDiagnostic('error', statement.line, statement.text, '当前窗口是只读内置容器，不能重新赋值。', '请把创建或查找结果保存到具体控件类型的局部变量。'));
          return;
        }
        if (targetPath.length === 1 && constantNames.has(normalizeIdentifier(targetName))) {
          diagnostics.push(createDiagnostic('error', statement.line, statement.text, `项目常量 ${targetName} 是只读值，不能重新赋值。`, '请改用局部变量或项目全局变量保存运行时变化的值。'));
          return;
        }
        const normalizedTargetName = normalizeIdentifier(targetName);
        // A designer control can expose property assignment syntax such as
        // `编辑框1.内容 = ...` without being a declared LingCpp variable.
        if (targetPath.length > 1 && designerControlNames.has(normalizedTargetName)) return;
        const rootType = scopeTypes.get(normalizedTargetName);
        const rootIsProjectType = projectTypes?.dataTypes.some(dataType => normalizeIdentifier(dataType.name) === normalizeIdentifier(rootType || ''));
        if (targetPath.length > 1 && rootType && !rootIsProjectType) return;
        let targetType = targetPath.length === 1 ? rootType : resolveProjectFieldPathType(rootType, targetPath.slice(1), projectTypes);
        if (targetType && targetSubscripted) {
          if (/(?:\[\]|［］)$/u.test(targetType)) {
            targetType = targetType.replace(/(?:\[\]|［］)$/u, '');
          } else {
            diagnostics.push(createDiagnostic('error', statement.line, statement.text, `变量 ${targetName} 不是数组，不能使用下标赋值。`, `请把 ${targetName} 声明为数组（类型后加 []），或去掉下标直接赋值。`));
            return;
          }
        }
        if (!targetType) {
          diagnostics.push({
            id: `lingcpp-undeclared-variable-${method.name}-${targetName}-${statement.line}`,
            line: statement.line,
            level: 'error',
            message: rootType ? `类型 ${rootType} 中不存在字段 ${targetPath.slice(1).join('.')}。` : `变量 ${targetName} 尚未声明。`,
            codeSnippet: statement.text,
            suggestion: `请在 ${method.name} 的局部变量表、程序集变量表或项目全局变量表中声明 ${targetName}。`
          });
          return;
        }
        const actualType = inferLingCppExpressionType(assignment[2] || '', scopeTypes, moduleContext, new Map(), projectTypes);
        if (actualType && !areLingCppTypesCompatible(targetType, actualType, moduleTypeCategories)) {
          diagnostics.push({
            id: `lingcpp-assignment-type-${method.name}-${targetName}-${statement.line}`,
            line: statement.line,
            level: 'error',
            message: `不能把 ${actualType} 赋值给 ${targetType} 变量 ${targetName}。`,
            codeSnippet: statement.text,
            suggestion: `请调整 ${targetName} 的类型或赋值表达式。`
          });
        }
      });
    });
  });
  return diagnostics;
}

interface LingCppConsecutiveAssignmentDiagnosticContext {
  statement: LingCppStatement;
  rule: LingCppConsecutiveAssignmentStatement;
  methodName: string;
  orderedLocals: LingCppLocalVariable[];
  scopeTypes: Map<string, string>;
  constantNames: ReadonlySet<string>;
  designerControlNames: ReadonlySet<string>;
  moduleContext?: LingCppModuleContext;
  moduleTypeCategories: LingCppModuleTypeCategories;
  projectTypes?: LingCppProjectTypeContext;
}

/**
 * 连续赋值语句诊断（与普通赋值行同一套类型兼容口径，不放宽也不收紧）：
 * 实参个数 → 目标左值形态 → 只读目标（局部/项目常量、当前窗口）→ 控件属性专项 →
 * 未声明 → 成员/下标元素类型解析 → 逐目标类型兼容。
 */
function getConsecutiveAssignmentStatementDiagnostics(context: LingCppConsecutiveAssignmentDiagnosticContext): LingCppDiagnostic[] {
  const {
    statement, rule, methodName, orderedLocals, scopeTypes, constantNames,
    designerControlNames, moduleContext, moduleTypeCategories, projectTypes
  } = context;
  const diagnostics: LingCppDiagnostic[] = [];
  const push = (kind: string, message: string, suggestion: string) => diagnostics.push({
    id: `lingcpp-consecutive-assignment-${kind}-${methodName}-${statement.line}`,
    line: statement.line,
    level: 'error',
    message,
    codeSnippet: statement.text,
    suggestion
  });

  if (!rule.wellFormed) {
    push('malformed', '连续赋值至少需要 1 个值和 1 个赋值目标，写法：连续赋值(值, 目标1, 目标2, ...)。',
      '第 1 个参数是值，其后每个参数都是一个赋值目标，例如：连续赋值(0, 人数, 名单[1])。');
    return diagnostics;
  }

  const actualType = inferLingCppExpressionType(rule.valueExpression, scopeTypes, moduleContext, new Map(), projectTypes);

  rule.targets.forEach((targetText, targetIndex) => {
    const position = targetIndex + 2;
    const parts = parseLingCppAssignmentTarget(targetText);
    if (!parts) {
      push('target-shape', `连续赋值的第 ${position} 个参数「${targetText}」不是合法赋值目标。`,
        '目标只能是已声明的变量、成员或数组元素（不带引号），例如：连续赋值(0, 人数, 名单[1])。');
      return;
    }
    const memberPath = [parts.head, ...parts.members];
    const pathText = memberPath.join('.');
    const pathSuffix = parts.subscript !== undefined ? `[${parts.subscript}]` : '';
    const normalizedHead = normalizeIdentifier(parts.head);
    const localConstant = orderedLocals.find(local => (
      local.isConstant && local.line < statement.line && normalizeIdentifier(local.name) === normalizedHead
    ));
    if (localConstant) {
      push('readonly-target', `局部常量 ${localConstant.name} 是只读值，不能作为连续赋值目标。`, '请改用普通局部变量保存运行时变化的值。');
      return;
    }
    if (constantNames.has(normalizedHead)) {
      push('readonly-target', `项目常量 ${parts.head} 是只读值，不能作为连续赋值目标。`, '请改用局部变量或项目全局变量保存运行时变化的值。');
      return;
    }
    if (memberPath.length === 1 && parts.head === '当前窗口') {
      push('readonly-target', '当前窗口是只读内置容器，不能作为连续赋值目标。', '请把创建或查找结果保存到具体控件类型的局部变量。');
      return;
    }
    // 控件属性目标（编辑框1.内容）按既有普通赋值口径交给控件引用/控件命令诊断，
    // 连续赋值一期不支持控件属性，生成端会按中文注释降级，不在这里重复报错。
    if (memberPath.length > 1 && designerControlNames.has(normalizedHead)) return;
    const rootType = scopeTypes.get(normalizedHead);
    const rootIsProjectType = projectTypes?.dataTypes.some(dataType => normalizeIdentifier(dataType.name) === normalizeIdentifier(rootType || ''));
    if (memberPath.length > 1 && rootType && !rootIsProjectType) return;
    let targetType = memberPath.length === 1 ? rootType : resolveProjectFieldPathType(rootType, memberPath.slice(1), projectTypes);
    if (!targetType) {
      push(rootType ? 'field-missing' : 'undeclared',
        rootType ? `类型 ${rootType} 中不存在字段 ${memberPath.slice(1).join('.')}。` : `变量 ${parts.head} 尚未声明。`,
        `请在 ${methodName} 的局部变量表、程序集变量表或项目全局变量表中声明 ${parts.head}。`);
      return;
    }
    if (parts.subscript !== undefined) {
      if (/(?:\[\]|［］)$/u.test(targetType)) {
        targetType = targetType.replace(/(?:\[\]|［］)$/u, '');
      } else {
        push('not-array', `变量 ${parts.head} 不是数组，不能使用下标作为连续赋值目标。`, `请把 ${parts.head} 声明为数组（类型后加 []），或去掉下标直接赋值。`);
        return;
      }
    }
    if (actualType && !areLingCppTypesCompatible(targetType, actualType, moduleTypeCategories)) {
      push('type',
        `不能把 ${actualType} 赋值给 ${targetType} 目标 ${pathText}${pathSuffix}（连续赋值第 ${position} 个参数）。`,
        `请调整连续赋值的值表达式，或修改 ${parts.head} 的类型。`);
    }
  });
  return diagnostics;
}

function getRuntimeControlDeclarationDiagnostics(
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  constants: LingCppConstant[],
  globals: LingCppGlobalVariable[]
): LingCppDiagnostic[] {
  const controlTypes = getLingCppRuntimeControlTypeNames(moduleContext);
  if (!controlTypes.size) return [];
  const diagnostics: LingCppDiagnostic[] = [];
  const isControl = (type: string | undefined) => Boolean(type && controlTypes.has(normalizeIdentifier(type.replace(/\[\]$/u, ''))));
  const reject = (line: number, name: string, position: string, suggestion: string) => diagnostics.push(createDiagnostic(
    'error', line, name, `${position} ${name} 不能使用运行时控件引用类型。`, suggestion
  ));

  constants.filter(item => isControl(item.type)).forEach(item => reject(item.line, item.name, '项目常量', '控件引用由窗口在运行时管理；请改为子程序局部变量。'));
  globals.filter(item => isControl(item.type)).forEach(item => reject(item.line, item.name, '项目全局变量', '控件引用不能跨窗口全局保存；请改为子程序局部变量、参数或返回值。'));
  program.dataTypes.forEach(dataType => dataType.fields.filter(field => isControl(field.type)).forEach(field => reject(
    field.line, field.name, `数据类型 ${dataType.name} 的字段`, '控件引用不能保存到记录字段；请在当前窗口子程序内使用。'
  )));
  const owners = [
    ...program.classes.map(cls => ({ name: cls.name, members: cls.members, methods: cls.methods })),
    ...program.functionLibraries.map(library => ({ name: library.name, members: [], methods: library.methods }))
  ];
  owners.forEach(owner => {
    owner.members.filter(member => isControl(member.type)).forEach(member => reject(
      member.line, member.name, `程序集 ${owner.name} 的成员`, '控件引用不能作为程序集成员保存；请在子程序中按标记查找或通过参数传递。'
    ));
    owner.methods.forEach(method => {
      if (/\[\]$/u.test(method.returnType) && isControl(method.returnType)) reject(method.line, method.name, '子程序返回值', '控件引用可以直接返回，但不能返回控件数组。');
      method.parameters.filter(parameter => /\[\]$/u.test(parameter.type) && isControl(parameter.type)).forEach(parameter => reject(
        method.line, parameter.name, '子程序参数', '控件参数必须是单一类型化引用，不能是数组。'
      ));
      (method.locals || []).filter(local => isControl(local.type)).forEach(local => {
        if (local.isConstant) reject(local.line, local.name, '局部常量', '控件引用可能失效，必须声明为普通局部变量。');
        if (local.isArray || /\[\]$/u.test(local.type)) reject(local.line, local.name, '局部数组', '控件引用只支持单一局部变量，不支持数组。');
      });
    });
  });
  return diagnostics;
}

function getLocalInitializerReferenceDiagnostics(
  method: LingCppMethod,
  local: NonNullable<LingCppMethod['locals']>[number],
  scopeTypes: ReadonlyMap<string, string>,
  allLocalPositions: ReadonlyMap<string, number>,
  methodNames: ReadonlySet<string>,
  designerControlNames: ReadonlySet<string>
): LingCppDiagnostic[] {
  const expression = local.initialValue || '';
  const withoutStrings = expression.replace(/(?:L)?"(?:\\.|[^"\\])*"|“[^”]*”/gu, match => ' '.repeat(match.length));
  const diagnostics: LingCppDiagnostic[] = [];
  const seen = new Set<string>();
  for (const match of withoutStrings.matchAll(/[\p{L}_][\p{L}\p{N}_]*/gu)) {
    const name = match[0];
    const normalized = normalizeIdentifier(name);
    if (seen.has(normalized) || /^(真|假|当前窗口)$/u.test(name)) continue;
    const index = match.index || 0;
    const before = withoutStrings.slice(0, index).trimEnd();
    const after = withoutStrings.slice(index + name.length);
    if (before.endsWith('.')) continue;
    if (before.endsWith('&') && methodNames.has(normalized)) continue;
    if (/^\s*[（(]/u.test(after)) continue;
    if (/^\s*\.\s*[\p{L}_][\p{L}\p{N}_]*\s*[（(]/u.test(after)) continue;
    if (designerControlNames.has(normalized)) continue;
    if (scopeTypes.has(normalized)) continue;
    seen.add(normalized);
    const declarationLine = allLocalPositions.get(normalized);
    const reason = normalized === normalizeIdentifier(local.name)
      ? '不能在初始化表达式中引用自身'
      : declarationLine !== undefined && declarationLine >= local.line
        ? `只能引用声明在它之前的局部值，${name} 尚未声明`
        : `引用了未知名称 ${name}`;
    diagnostics.push({
      id: `lingcpp-local-initializer-reference-${method.name}-${local.name}-${normalized}-${local.line}`,
      line: local.line,
      level: 'error',
      message: `${local.isConstant ? '局部常量' : '局部变量'} ${local.name} 的初始值无效：${reason}。`,
      codeSnippet: expression,
      suggestion: '请只使用参数、成员、项目符号、前置局部值或可调用的子程序与模块命令。'
    });
  }
  return diagnostics;
}

function getModuleUsageDiagnostics(source: string, moduleContext?: LingCppModuleContext): LingCppDiagnostic[] {
  if (!moduleContext?.availableModules?.length) return [];
  const enabledModules = getEnabledLingCppModuleContributions(moduleContext);
  const enabledIds = new Set(enabledModules.map(module => module.manifest.id));
  // 已启用模块提供的命令名（含别名）。未启用模块的同名命令能从启用模块解析，
  // 源码是合法的，不应误报“尚未引用该模块”。
  const enabledCommandNames = new Set<string>(
    enabledModules.flatMap(module => module.manifest.contributes?.commands || [])
      .flatMap(command => [command.name, ...(command.aliases || [])])
      .map(name => normalizeIdentifier(name))
      .filter(Boolean)
  );
  const diagnostics: LingCppDiagnostic[] = [];
  const lines = splitLines(source);
  const opaqueLines = collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(lines), lines.length);
  // @ 内嵌 C++ 行是逐字透传的原始 C++（`全部数据.find(` 是 STL 成员调用不是中文命令），
  // 与功能库扫描同一豁免原则：命令名识别只看 .lcpp DSL 行，不看 @ 行。
  const inlineCppLines = new Set(collectInlineCppLines(source).map(line => line.line));

  moduleContext.availableModules
    .filter(module => !enabledIds.has(module.manifest.id))
    .forEach(module => {
      (module.manifest.contributes?.commands || []).forEach(command => {
        const invokedName = [command.name, ...(command.aliases || [])]
          .find(name => lines.some((line, index) => !opaqueLines.has(index + 1) && !inlineCppLines.has(index + 1) && containsCommandInvocation(line, name)));
        const lineIndex = invokedName ? lines.findIndex((line, index) => !opaqueLines.has(index + 1) && !inlineCppLines.has(index + 1) && containsCommandInvocation(line, invokedName)) : -1;
        if (lineIndex < 0) return;
        if (invokedName && enabledCommandNames.has(normalizeIdentifier(invokedName))) return;
        diagnostics.push({
          id: `lingcpp-module-disabled-${module.manifest.id}-${command.name}-${lineIndex + 1}`,
          line: lineIndex + 1,
          level: 'warning',
          message: `命令 ${invokedName || command.name} 来自 ${module.manifest.name}，当前项目尚未引用该模块。`,
          codeSnippet: lines[lineIndex],
          suggestion: `请在模块页启用 ${module.manifest.name}，或移除该命令调用。`
        });
      });
    });

  return diagnostics;
}

const THREADING_LEGACY_MIGRATIONS: Record<(typeof THREADING_LEGACY_COMMANDS)[number], string> = {
  线程_启动延时输出: '新建工作处理器，在其中调用 线程_协作等待(毫秒) 和 调试输出，再使用 线程_提交(&工作处理器, 参数...)。',
  线程_等待全部: '保存线程任务，并改用 线程_等待全部超时(超时毫秒, 任务...)。',
  线程_活动数量: '改用 线程池_取运行数量(线程池_取默认池()) 与 线程池_取等待数量(线程池_取默认池())。',
  线程_硬件并发数: '改用 线程池_取硬件并发数()。',
  线程_休眠: '工作处理器内改用可响应取消的 线程_协作等待(毫秒)。',
  线程_启动延时设置文本: '把延时工作放入工作处理器，把控件更新放入完成处理器；完成处理器会在 UI 线程执行。',
  线程_启动延时添加行: '把延时工作放入工作处理器，把列表更新放入完成处理器；不要把 controlRef 传入工作线程。',
  线程_启动延时添加项目: '把延时工作放入工作处理器，把列表更新放入完成处理器；不要把 controlRef 传入工作线程。',
  线程_批量启动: '改为自定义线程池 + 工作/进度/完成处理器，并由进度处理器更新 UI。'
};

function getCronDiagnostics(
  source: string,
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  globals: LingCppGlobalVariable[]
): LingCppDiagnostic[] {
  const cronModule = (moduleContext?.enabledModules || []).find(module => module.manifest.id === 'lingbuilder.cron');
  if (!cronModule) return [];
  const diagnostics: LingCppDiagnostic[] = [];
  const sourceLines = splitLines(source);
  const opaqueLines = collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(sourceLines), sourceLines.length);
  const controlRefCommands = getEnabledLingCppModuleContributions(moduleContext).flatMap(module => {
    const aliases = new Map((module.manifest.contributes?.commands || []).map(command => [command.name, command.aliases || []]));
    return (module.manifest.bindings?.commands || [])
      .filter(binding => (binding.parameters || []).some(parameter => parameter.type === 'controlRef'))
      .flatMap(binding => [binding.command, ...(aliases.get(binding.command) || [])]);
  });
  const globalTypes = new Map(globals.map(global => [normalizeIdentifier(global.name), global.type]));

  program.classes.forEach(cls => {
    const handlers = new Map(cls.methods.map(method => [normalizeIdentifier(method.name), method]));
    const workerHandlers = new Set<string>();
    cls.methods.forEach(caller => {
      caller.statements.forEach(statement => {
        if (isLingCppCommentLine(statement.text) || statement.endLine) return;
        if (opaqueLines.has(statement.line)) return;
        extractCommandInvocationArguments(statement.text, 'cron_定时_提交线程').forEach(args => {
          const reference = args[1]?.trim().match(/^&([\p{L}_][\p{L}\p{N}_]*)$/u)?.[1];
          if (reference) workerHandlers.add(normalizeIdentifier(reference));
        });
      });
    });
    if (workerHandlers.size === 0) return;
    const memberNames = new Set(cls.members.map(member => normalizeIdentifier(member.name)));
    handlers.forEach((handler, handlerKey) => {
      if (!workerHandlers.has(handlerKey)) return;
      const usesMutex = handler.statements.some(statement => containsCommandInvocation(statement.text.split('\n')[0] || '', '互斥锁_执行') || containsCommandInvocation(statement.text.split('\n')[0] || '', '互斥锁_尝试执行'));
      const workerExpressions = [
        ...handler.statements,
        ...(handler.locals || []).filter(local => local.initialValue).map(local => ({
          line: local.line,
          text: sourceLines[local.line - 1] || local.initialValue || ''
        }))
      ];
      workerExpressions.forEach(expression => {
        if (isLingCppCommentLine(expression.text)) return;
        const uiCall = controlRefCommands.find(command => containsCommandInvocation(expression.text, command))
          || expression.text.match(/(?:^|[^\p{L}\p{N}_])((?:控件|窗口|列表视图|表格|树形框|选项卡|信息框|文件对话框|菜单|EdgeView|CEF3|FBro)_[\p{L}\p{N}_]+|信息框)\s*[（(]/u)?.[1];
        if (uiCall) diagnostics.push(createDiagnostic('error', expression.line, expression.text, `cron 工作处理器 ${handler.name} 在后台线程执行，不能调用 UI/controlRef 命令 ${uiCall}。`, '把界面操作移动到完成处理器；它在注册窗口 UI 线程执行。'));
      });
      handler.statements.forEach(statement => {
        if (isLingCppCommentLine(statement.text) || statement.endLine) return;
        const assignment = statement.text.match(/^\s*([\p{L}_][\p{L}\p{N}_]*)\s*[=＝](?!=)/u)?.[1];
        const writesShared = assignment && (memberNames.has(normalizeIdentifier(assignment)) || globalTypes.has(normalizeIdentifier(assignment)));
        if (writesShared && !usesMutex) diagnostics.push(createDiagnostic('warning', statement.line, statement.text, `cron 工作处理器 ${handler.name} 写入共享值 ${assignment}，但未检测到互斥锁保护。`, '请使用 互斥锁_执行/互斥锁_尝试执行，或改用线程原子整数。'));
      });
    });
  });
  return diagnostics;
}

function getThreadingDiagnostics(
  source: string,
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  globals: LingCppGlobalVariable[],
  projectTypes?: LingCppProjectTypeContext
): LingCppDiagnostic[] {
  const threadingModule = [...(moduleContext?.enabledModules || []), ...(moduleContext?.availableModules || [])]
    .find(module => module.manifest.id === 'lingbuilder.threading');
  if (!threadingModule) return [];
  const diagnostics: LingCppDiagnostic[] = [];
  const sourceLines = splitLines(source);
  const opaqueLines = collectLingCppTextBlockOpaqueLines(scanLingCppTextBlockRanges(sourceLines), sourceLines.length);
  // @ 内嵌 C++ 行是原始 C++，与功能库扫描同一豁免原则：旧命令识别只看 .lcpp DSL 行。
  const inlineCppLines = new Set(collectInlineCppLines(source).map(line => line.line));

  THREADING_LEGACY_COMMANDS.forEach(command => sourceLines.forEach((line, index) => {
    if (opaqueLines.has(index + 1) || inlineCppLines.has(index + 1)) return; // 多行文本块内容与 @ 内嵌 C++ 都不算旧命令调用
    if (!containsCommandInvocation(line, command)) return;
    diagnostics.push(createDiagnostic(
      'error', index + 1, line,
      `多线程模块 2.0 已删除旧命令 ${command}，不能继续构建。`,
      THREADING_LEGACY_MIGRATIONS[command]
    ));
  }));

  const enabledThreading = (moduleContext?.enabledModules || []).find(module => module.manifest.id === 'lingbuilder.threading');
  if (!enabledThreading) return diagnostics;
  const managedBindings = (enabledThreading.manifest.bindings?.commands || []).filter(binding => binding.invocation?.kind === 'managedTask');
  const opaqueTypes = new Set((moduleContext?.enabledModules || []).flatMap(module => (module.manifest.contributes?.types || [])
    .filter(type => (type.kind || 'opaque') === 'opaque' && module.manifest.id !== 'lingbuilder.threading')
    .map(type => normalizeIdentifier(type.name))));
  const structuredTypes = new Set([
    ...(projectTypes?.dataTypes || []).map(type => normalizeIdentifier(type.name)),
    ...(moduleContext?.enabledModules || []).flatMap(module => (module.manifest.contributes?.types || [])
      .filter(type => type.kind === 'record' || type.kind === 'array')
      .map(type => normalizeIdentifier(type.name)))
  ]);
  const globalTypes = new Map(globals.map(global => [normalizeIdentifier(global.name), global.type]));
  const controlRefCommands = getEnabledLingCppModuleContributions(moduleContext).flatMap(module => {
    const aliases = new Map((module.manifest.contributes?.commands || []).map(command => [command.name, command.aliases || []]));
    return (module.manifest.bindings?.commands || [])
      .filter(binding => (binding.parameters || []).some(parameter => parameter.type === 'controlRef'))
      .flatMap(binding => [binding.command, ...(aliases.get(binding.command) || [])]);
  });

  program.classes.forEach(cls => {
    const handlers = new Map(cls.methods.map(method => [normalizeIdentifier(method.name), method]));
    cls.methods.forEach(caller => {
      const scopeTypes = new Map<string, string>(globalTypes);
      cls.members.forEach(member => scopeTypes.set(normalizeIdentifier(member.name), member.isArray ? `${member.type}[]` : member.type));
      caller.parameters.forEach(item => scopeTypes.set(normalizeIdentifier(item.name), item.type));
      (caller.locals || []).forEach(item => scopeTypes.set(normalizeIdentifier(item.name), item.isArray ? `${item.type}[]` : item.type));

      caller.statements.filter(statement => !isLingCppCommentLine(statement.text) && !statement.endLine).forEach(statement => managedBindings.forEach(binding => {
        const commandNames = [binding.command, ...((enabledThreading.manifest.contributes?.commands || []).find(command => command.name === binding.command)?.aliases || [])];
        commandNames.flatMap(command => extractCommandInvocationArguments(statement.text, command)).forEach(args => {
          validateThreadingManagedInvocation(binding, args, statement, handlers, scopeTypes, moduleContext, projectTypes, opaqueTypes, structuredTypes, diagnostics);
        });
      }));
    });

    const memberNames = new Set(cls.members.map(member => normalizeIdentifier(member.name)));
    handlers.forEach(handler => {
      if (!isThreadWorkerHandler(source, handler.name, managedBindings)) return;
      const usesMutex = handler.statements.some(statement => containsCommandInvocation(statement.text.split('\n')[0] || '', '互斥锁_执行') || containsCommandInvocation(statement.text.split('\n')[0] || '', '互斥锁_尝试执行'));
      const workerExpressions = [
        ...handler.statements,
        ...(handler.locals || []).filter(local => local.initialValue).map(local => ({
          line: local.line,
          text: sourceLines[local.line - 1] || local.initialValue || ''
        }))
      ];
      workerExpressions.forEach(expression => {
        const uiCall = controlRefCommands.find(command => containsCommandInvocation(expression.text, command))
          || expression.text.match(/(?:^|[^\p{L}\p{N}_])((?:控件|窗口|列表视图|表格|树形框|选项卡|信息框|文件对话框|菜单|EdgeView|CEF3|FBro)_[\p{L}\p{N}_]+|信息框)\s*[（(]/u)?.[1];
        if (uiCall) diagnostics.push(createDiagnostic('error', expression.line, expression.text, `工作处理器 ${handler.name} 不能调用 UI/controlRef 命令 ${uiCall}。`, '把 UI 操作移动到进度处理器或完成处理器；它们会在发起窗口 UI 线程执行。'));
      });
      handler.statements.forEach(statement => {
        const assignment = statement.text.match(/^\s*([\p{L}_][\p{L}\p{N}_]*)\s*[=＝](?!=)/u)?.[1];
        const writesShared = assignment && (memberNames.has(normalizeIdentifier(assignment)) || globalTypes.has(normalizeIdentifier(assignment)));
        if (writesShared && !usesMutex) diagnostics.push(createDiagnostic('warning', statement.line, statement.text, `工作处理器 ${handler.name} 写入共享值 ${assignment}，但未检测到互斥锁保护。`, '请使用 互斥锁_执行/互斥锁_尝试执行，或改用线程原子整数。'));
      });
    });
  });
  return diagnostics;
}

function validateThreadingManagedInvocation(
  binding: ModuleCommandBinding,
  args: string[],
  statement: LingCppStatement,
  handlers: Map<string, LingCppMethod>,
  scopeTypes: Map<string, string>,
  moduleContext: LingCppModuleContext | undefined,
  projectTypes: LingCppProjectTypeContext | undefined,
  opaqueTypes: Set<string>,
  structuredTypes: Set<string>,
  diagnostics: LingCppDiagnostic[]
): void {
  if (binding.invocation?.kind !== 'managedTask') return;
  const invocation = binding.invocation;
  const requiredCount = invocation.variadicParameterIndex;
  if (args.length < requiredCount) {
    diagnostics.push(createDiagnostic('error', statement.line, statement.text, `${binding.command} 缺少处理器或固定参数。`, `请按 ${binding.command} 的补全签名填写参数。`));
    return;
  }
  const worker = requireThreadHandler(binding, '工作处理器', args[invocation.workerParameterIndex], statement, handlers, diagnostics);
  const values = args.slice(invocation.variadicParameterIndex);
  if (worker) {
    if (worker.parameters.length !== values.length) {
      diagnostics.push(createDiagnostic('error', statement.line, statement.text, `工作处理器 ${worker.name} 需要 ${worker.parameters.length} 个参数，但提交了 ${values.length} 个。`, '参数数量必须与工作处理器形参逐项一致；允许 0 个或任意多个参数。'));
    }
    worker.parameters.forEach((parameter, index) => {
      if (!isThreadCopyableType(parameter.type, opaqueTypes, structuredTypes)) {
        diagnostics.push(createDiagnostic('error', statement.line, statement.text, `工作处理器参数 ${parameter.name} 的类型 ${parameter.type} 不能在线程间按值深拷贝。`, '仅允许基础类型、文本、字节集、数组、记录及多线程模块自己的受管句柄；禁止 controlRef、外部 opaque、原生句柄和引用。'));
      }
      const actual = values[index] ? inferLingCppExpressionType(values[index]!, scopeTypes, moduleContext, new Map(), projectTypes) : undefined;
      if (actual && !areLingCppTypesCompatible(parameter.type, actual)) {
        diagnostics.push(createDiagnostic('error', statement.line, statement.text, `传给 ${worker.name} 的第 ${index + 1} 个参数类型为 ${actual}，与形参 ${parameter.type} 不匹配。`, '请调整提交参数或工作处理器形参，参数必须逐项匹配。'));
      }
    });
  }

  if (invocation.progressParameterIndex !== undefined) {
    const progress = requireThreadHandler(binding, '进度处理器', args[invocation.progressParameterIndex], statement, handlers, diagnostics);
    if (progress && (!isVoidType(progress.returnType) || progress.parameters.length !== 3
      || !isTaskType(progress.parameters[0]?.type) || !areLingCppTypesCompatible('整数型', progress.parameters[1]?.type || '')
      || !areLingCppTypesCompatible('文本型', progress.parameters[2]?.type || ''))) {
      diagnostics.push(createDiagnostic('error', statement.line, statement.text, `进度处理器 ${progress.name} 的签名无效。`, '进度处理器必须为：空 处理器(线程任务 任务, 整数型 百分比, 文本型 说明)。'));
    }
  }

  if (invocation.completionParameterIndex !== undefined) {
    const completion = requireThreadHandler(binding, '完成处理器', args[invocation.completionParameterIndex], statement, handlers, diagnostics);
    if (completion && worker) {
      const expectedCount = isVoidType(worker.returnType) ? 1 : 2;
      const resultMatches = expectedCount === 1 || areLingCppTypesCompatible(worker.returnType, completion.parameters[1]?.type || '');
      if (!isVoidType(completion.returnType) || completion.parameters.length !== expectedCount || !isTaskType(completion.parameters[0]?.type) || !resultMatches) {
        diagnostics.push(createDiagnostic('error', statement.line, statement.text, `完成处理器 ${completion.name} 与工作处理器 ${worker.name} 的返回类型不匹配。`, isVoidType(worker.returnType)
          ? '工作返回空时，完成处理器必须为：空 处理器(线程任务 任务)。'
          : `完成处理器必须为：空 处理器(线程任务 任务, ${worker.returnType} 结果)。`));
      }
    }
  }
}

function requireThreadHandler(
  binding: ModuleCommandBinding,
  role: string,
  value: string | undefined,
  statement: LingCppStatement,
  handlers: Map<string, LingCppMethod>,
  diagnostics: LingCppDiagnostic[]
): LingCppMethod | undefined {
  const reference = value?.trim().match(/^&([\p{L}_][\p{L}\p{N}_]*)$/u)?.[1];
  if (!reference) {
    diagnostics.push(createDiagnostic('error', statement.line, statement.text, `${binding.command} 的${role}必须使用 &处理器名 引用语法。`, '不要使用字符串或普通变量传递处理器。'));
    return undefined;
  }
  const handler = handlers.get(normalizeIdentifier(reference));
  if (!handler) diagnostics.push(createDiagnostic('error', statement.line, statement.text, `找不到${role} ${reference}。`, '请在当前窗口类中声明该处理器，并保持签名一致。'));
  return handler;
}

function isThreadCopyableType(type: string, opaqueTypes: Set<string>, structuredTypes: Set<string>): boolean {
  const normalized = type.trim().replace(/(?:\[\]|［］)$/u, '');
  const key = normalizeIdentifier(normalized);
  if (/^(?:文本型|文本|字符串|字符串型|整数型|整数|长整数型|长整数|小数型|小数|单精度小数型|单精度小数|双精度|双精度型|双精度小数型|逻辑型|逻辑|布尔型|布尔|字节型|字节|字节集)$/u.test(normalized)) return true;
  if (/^(?:线程任务|线程任务状态|线程池|线程互斥锁|线程原子整数|线程同步事件|线程信号量)$/u.test(normalized)) return true;
  if (structuredTypes.has(key)) return true;
  if (opaqueTypes.has(key) || /(?:控件|窗体|窗口|句柄|指针|引用|&|\*)/u.test(normalized)) return false;
  return false;
}

function isVoidType(type: string | undefined): boolean { return !type || /^(?:空|void)$/iu.test(type.trim()); }
function isTaskType(type: string | undefined): boolean { return Boolean(type && /^(?:线程任务|长整数型|长整数)$/u.test(type.trim())); }

function isThreadWorkerHandler(source: string, handlerName: string, bindings: ModuleCommandBinding[]): boolean {
  return bindings.some(binding => {
    const invocation = binding.invocation;
    if (invocation?.kind !== 'managedTask' || invocation.operation !== 'submit') return false;
    return [binding.command].some(command => extractCommandInvocationArguments(source, command)
      .some(args => args[invocation.workerParameterIndex]?.trim() === `&${handlerName}`));
  });
}

function getModuleHandlerDiagnostics(source: string, program: LingCppProgram, moduleContext?: LingCppModuleContext): LingCppDiagnostic[] {
  const diagnostics: LingCppDiagnostic[] = [];
  // 项目 C++ 源码库声明文件：命令行是声明不是调用，处理器参数写的是签名不是 &引用，
  // 调用形态扫描会把每条声明误判成「缺 &引用/处理器不存在」，整文件跳过。
  if ((program.cppLibraries?.length || 0) > 0) return diagnostics;
  const handlers = new Map<string, LingCppMethod[]>();
  [...program.classes.flatMap(cls => cls.methods), ...program.functionLibraries.flatMap(library => library.methods)].forEach(method => {
    const key = normalizeIdentifier(method.name);
    handlers.set(key, [...(handlers.get(key) || []), method]);
  });
  const bindingsByCommand = new Map<string, Array<{ binding: ModuleCommandBinding; handlerIndexes: number[] }>>();
  getEnabledLingCppModuleContributions(moduleContext).forEach(module => {
    (module.manifest.bindings?.commands || []).forEach(binding => {
      if (binding.invocation?.kind === 'managedTask') return;
      const handlerIndexes = (binding.parameters || []).map((parameter, index) => parameter.type === 'handler' ? index : -1).filter(index => index >= 0);
      if (handlerIndexes.length === 0) return;
      const aliases = (module.manifest.contributes?.commands || []).find(command => command.name === binding.command)?.aliases || [];
      [binding.command, ...aliases].forEach(commandName => {
        const entries = bindingsByCommand.get(commandName);
        const entry = { binding, handlerIndexes };
        if (entries) entries.push(entry);
        else bindingsByCommand.set(commandName, [entry]);
      });
    });
  });
  if (bindingsByCommand.size === 0) return diagnostics;

  // 单趟调用索引 + 按命令名查询：避免「绑定数 × 行数」的全文重扫（大模块下是打开文件卡顿的主因）。
  const invocationIndex = getSourceInvocationIndex(source);
  bindingsByCommand.forEach((entries, commandName) => {
    const invocations = invocationIndex.get(commandName);
    if (!invocations) return;
    entries.forEach(({ binding, handlerIndexes }) => invocations.forEach(invocation => {
      const line = invocation.lineText;
      handlerIndexes.forEach(index => {
        const value = invocation.args[index]?.trim();
        const parameter = binding.parameters?.[index];
        if (!value && parameter?.optional) return;
        const signature = parameter?.handlerSignature;
        if (signature) {
          const reference = value?.match(/^&([\p{L}_][\p{L}\p{N}_]*)$/u)?.[1];
          const legacy = parseStringLiteralArgument(value);
          if (!reference) {
            diagnostics.push({
              id: `lingcpp-handler-reference-${binding.command}-${invocation.line}-${index}`,
              line: invocation.line,
              level: 'error',
              message: `命令 ${binding.command} 的处理器必须使用 &处理器名 引用语法。`,
              codeSnippet: line,
              suggestion: legacy ? `请改为 &${legacy}。` : '请引用当前类中签名匹配的事件或方法。'
            });
            return;
          }
          const candidates = handlers.get(normalizeIdentifier(reference)) || [];
          if (candidates.length === 0) {
            diagnostics.push({
              id: `lingcpp-handler-missing-${binding.command}-${invocation.line}-${index}`,
              line: invocation.line,
              level: 'error',
              message: `命令 ${binding.command} 引用的处理器 ${reference} 不存在。`,
              codeSnippet: line,
              suggestion: `请在当前类中声明 ${signature.returnType} ${reference}(${signature.parameterTypes.join(', ')})。`
            });
            return;
          }
          const matches = candidates.some(handler => {
            if (handler.parameters.length !== signature.parameterTypes.length) return false;
            if (!handler.parameters.every((item, parameterIndex) => areLingCppTypesCompatible(signature.parameterTypes[parameterIndex] || '', item.type))) return false;
            return isVoidType(signature.returnType)
              ? isVoidType(handler.returnType)
              : areLingCppTypesCompatible(signature.returnType, handler.returnType || '空');
          });
          if (!matches) diagnostics.push({
            id: `lingcpp-handler-signature-${binding.command}-${invocation.line}-${index}`,
            line: invocation.line,
            level: 'error',
            message: `命令 ${binding.command} 的处理器 ${reference} 签名不匹配。`,
            codeSnippet: line,
            suggestion: `处理器必须声明为 ${signature.returnType} ${reference}(${signature.parameterTypes.join(', ')})。`
          });
          return;
        }
        const legacy = parseStringLiteralArgument(value);
        if (!legacy || value?.startsWith('&')) return;
        diagnostics.push({
          id: `lingcpp-handler-reference-migration-${binding.command}-${invocation.line}-${index}`,
          line: invocation.line,
          level: 'warning',
          message: `命令 ${binding.command} 的处理器字符串写法仅用于旧项目兼容。`,
          codeSnippet: line,
          suggestion: `请改为 &${legacy}，以便补全、诊断、跳转、重命名和 C++ 生成统一识别处理器引用。`
        });
      });
    }));
  });
  return diagnostics;
}

/** raw 参数是 UTF-8 字节指针+长度 ABI（new_emoji 底层导出等）；.lcpp 字符串会编译为
 * 宽字符指针，直接传入必然 MSVC C2664 编译失败。编辑期给出阻断诊断并提示改用高层命令。 */
function getModuleRawParameterDiagnostics(source: string, moduleContext?: LingCppModuleContext): LingCppDiagnostic[] {
  const diagnostics: LingCppDiagnostic[] = [];
  const rawBindings: Array<{ name: string; binding: ModuleCommandBinding; rawIndexes: number[] }> = [];
  getEnabledLingCppModuleContributions(moduleContext).forEach(module => {
    (module.manifest.bindings?.commands || []).forEach(binding => {
      const rawIndexes = (binding.parameters || [])
        .map((parameter, index) => parameter.type === 'raw' ? index : -1)
        .filter(index => index >= 0);
      if (rawIndexes.length === 0) return;
      const aliases = (module.manifest.contributes?.commands || []).find(command => command.name === binding.command)?.aliases || [];
      [binding.command, ...aliases].forEach(name => rawBindings.push({ name, binding, rawIndexes }));
    });
  });
  if (rawBindings.length === 0) return diagnostics;

  // 与处理器诊断同理：单趟调用索引 + 按命令名查询，避免「绑定数 × 行数」的全文重扫。
  const invocationIndex = getSourceInvocationIndex(source);
  rawBindings.forEach(({ name, binding, rawIndexes }) => {
    const invocations = invocationIndex.get(name);
    if (!invocations) return;
    invocations.forEach(invocation => {
      rawIndexes.forEach(index => {
        const value = invocation.args[index]?.trim();
        const parameter = binding.parameters?.[index];
        if (!value && parameter?.optional) return;
        if (!parseStringLiteralArgument(value)) return;
        diagnostics.push({
          id: `lingcpp-raw-bytes-argument-${binding.command}-${invocation.line}-${index}`,
          line: invocation.line,
          level: 'error',
          message: `命令 ${binding.command} 的参数 ${parameter?.name || `第 ${index + 1} 个`} 是 UTF-8 字节指针，不能直接传字符串（生成 C++ 无法编译）。`,
          codeSnippet: invocation.lineText,
          suggestion: '请改用模块提供的宽字符高层命令（如 NE表格_/NE富列表_/NE菜单_/NE徽标_/NE_显示消息框 系列）；底层直调命令仅用于句柄与数值类高级调用。'
        });
      });
    });
  });
  return diagnostics;
}

function containsCommandInvocation(line: string, commandName: string): boolean {
  if (!commandName || !line.includes(commandName)) return false;
  const escaped = commandName.replace(/[.*?+{}()[\]\\]/g, '\\$&');
  // 命令名前必须是非标识符字符：否则 NE_显示消息框 会被当作 显示消息框 的调用（子串误匹配）。
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}\\s*[（(]`, 'u').test(line);
}

interface LingCppLineInvocation {
  name: string;
  start: number;
  end: number;
  args: string[];
}

interface LingCppSourceInvocation {
  name: string;
  /** 1 基行号。 */
  line: number;
  /** 所在行原文，用于诊断 codeSnippet。 */
  lineText: string;
  args: string[];
}

const IDENTIFIER_CHARACTER_RE = /[\p{L}\p{N}_]/u;

/** 单行调用扫描：识别 `名称(` 并配对括号（字符串字面量内的括号不参与配对）。
 *  同名嵌套只保留最外层，与「逐命令正则匹配后跳过实参」的语义一致。 */
function collectLineInvocations(line: string): LingCppLineInvocation[] {
  const found: LingCppLineInvocation[] = [];
  const length = line.length;
  let cursor = 0;
  while (cursor < length) {
    const character = line[cursor] || '';
    if (character === '"' || character === '“') {
      const quote = character;
      cursor += 1;
      while (cursor < length) {
        const current = line[cursor] || '';
        if (quote === '"' && current === '\\') {
          cursor += 2;
          continue;
        }
        cursor += 1;
        if (current === quote || (quote === '“' && current === '”')) break;
      }
      continue;
    }
    if (!/[\p{L}_]/u.test(character)) {
      cursor += 1;
      continue;
    }
    const nameStart = cursor;
    cursor += 1;
    while (cursor < length && IDENTIFIER_CHARACTER_RE.test(line[cursor] || '')) cursor += 1;
    const name = line.slice(nameStart, cursor);
    let openIndex = cursor;
    while (openIndex < length && /\s/u.test(line[openIndex] || '')) openIndex += 1;
    const open = line[openIndex];
    if (open !== '(' && open !== '（') continue;
    const closing = open === '（' ? '）' : ')';
    let depth = 1;
    let scan = openIndex + 1;
    let quote: string | null = null;
    while (scan < length) {
      const current = line[scan] || '';
      if (quote) {
        if (quote === '"' && current === '\\') {
          scan += 2;
          continue;
        }
        scan += 1;
        if (current === quote || (quote === '“' && current === '”')) quote = null;
        continue;
      }
      if (current === '"' || current === '“') {
        quote = current;
        scan += 1;
        continue;
      }
      if (current === open) depth += 1;
      else if (current === closing) {
        depth -= 1;
        if (depth === 0) break;
      }
      scan += 1;
    }
    if (depth !== 0) {
      cursor = openIndex + 1;
      continue;
    }
    found.push({ name, start: nameStart, end: scan, args: splitModuleCallArguments(line.slice(openIndex + 1, scan)) });
    // 继续扫描实参内部以记录嵌套调用；同名嵌套会在下面被过滤掉。
    cursor = openIndex + 1;
  }

  if (found.length <= 1) return found;
  const kept: LingCppLineInvocation[] = [];
  const rangesByName = new Map<string, Array<{ start: number; end: number }>>();
  found
    .slice()
    .sort((left, right) => left.start - right.start || right.end - left.end)
    .forEach(invocation => {
      const ranges = rangesByName.get(invocation.name) || [];
      if (ranges.some(range => invocation.start > range.start && invocation.end <= range.end)) return;
      ranges.push({ start: invocation.start, end: invocation.end });
      rangesByName.set(invocation.name, ranges);
      kept.push(invocation);
    });
  return kept;
}

const INVOCATION_INDEX_CACHE_LIMIT = 6;
const invocationIndexCache = new Map<string, Map<string, LingCppSourceInvocation[]>>();

/** 全文件单趟调用索引：命令名 → 调用位置与实参。
 *  模块绑定动辄上千条，逐命令反复全文扫描（绑定数 × 行数）是编辑器打开大文件卡顿的主因，
 *  这里统一扫描一次后按命令名查询。 */
function getSourceInvocationIndex(source: string): Map<string, LingCppSourceInvocation[]> {
  const cached = invocationIndexCache.get(source);
  if (cached) return cached;
  const index = new Map<string, LingCppSourceInvocation[]>();
  splitLines(source).forEach((line, lineIndex) => {
    if (!line.includes('(') && !line.includes('（')) return;
    if (isLingCppCommentLine(line.trim())) return;
    collectLineInvocations(line).forEach(invocation => {
      const entry: LingCppSourceInvocation = { name: invocation.name, line: lineIndex + 1, lineText: line, args: invocation.args };
      const list = index.get(invocation.name);
      if (list) list.push(entry);
      else index.set(invocation.name, [entry]);
    });
  });
  if (invocationIndexCache.size >= INVOCATION_INDEX_CACHE_LIMIT) {
    const oldest = invocationIndexCache.keys().next().value;
    if (oldest !== undefined) invocationIndexCache.delete(oldest);
  }
  invocationIndexCache.set(source, index);
  return index;
}

function collectModuleCallbackHandlerNames(source: string, moduleContext?: LingCppModuleContext): Set<string> {
  const handlers = new Set<string>();
  const callbackBindings: Array<{ name: string; callbackParameterIndexes: number[] }> = [];
  getEnabledLingCppModuleContributions(moduleContext).forEach(module => {
    (module.manifest.bindings?.commands || []).forEach(binding => {
      const callbackParameterIndexes = (binding.parameters || [])
        .map((parameter, index) => isModuleCallbackParameter(parameter.name, parameter.description) ? index : -1)
        .filter(index => index >= 0);
      if (callbackParameterIndexes.length === 0) return;
      const aliases = (module.manifest.contributes?.commands || [])
        .find(command => command.name === binding.command)?.aliases || [];
      [binding.command, ...aliases].forEach(name => callbackBindings.push({ name, callbackParameterIndexes }));
    });
  });
  if (callbackBindings.length === 0) return handlers;

  const index = getSourceInvocationIndex(source);
  callbackBindings.forEach(({ name, callbackParameterIndexes }) => {
    (index.get(name) || []).forEach(invocation => {
      callbackParameterIndexes.forEach(parameterIndex => {
        const handlerName = parseModuleHandlerArgument(invocation.args[parameterIndex]);
        if (handlerName) handlers.add(normalizeIdentifier(handlerName));
      });
    });
  });
  return handlers;
}

function parseModuleHandlerArgument(value?: string): string | undefined {
  const reference = value?.trim().match(/^&([\w\u4e00-\u9fa5]+)$/u);
  return reference?.[1] || parseStringLiteralArgument(value);
}

function isModuleCallbackParameter(name: string, description?: string): boolean {
  return /(?:事件)?(?:处理器|回调)(?:名|名称)?|handler|callback/iu.test(`${name} ${description || ''}`);
}

/** 数组命令直接操作调用方的数组值，因此实参必须是真实数组左值，成员值也必须与元素类型一致。 */
function getArrayCommandDiagnostics(
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  globals: LingCppGlobalVariable[],
  projectTypes?: LingCppProjectTypeContext
): LingCppDiagnostic[] {
  const arrayCommands = getEnabledLingCppModuleContributions(moduleContext).flatMap(module => {
    const aliases = new Map((module.manifest.contributes?.commands || []).map(command => [command.name, command.aliases || []]));
    return (module.manifest.bindings?.commands || [])
      .filter(binding => (binding.parameters || []).some(parameter => parameter.type === 'array'))
      .flatMap(binding => [binding.command, ...(aliases.get(binding.command) || [])].map(name => ({ name, binding })));
  });
  if (arrayCommands.length === 0) return [];

  const diagnostics: LingCppDiagnostic[] = [];
  const globalTypes = new Map(globals.map(global => [
    normalizeIdentifier(global.name),
    global.isArray ? `${global.type}[]` : global.type
  ]));
  const owners = [
    ...program.classes.map(cls => ({ members: cls.members, methods: cls.methods })),
    ...program.functionLibraries.map(library => ({ members: [] as LingCppClass['members'], methods: library.methods }))
  ];

  owners.forEach(owner => {
    owner.methods.forEach(method => {
      const scopeTypes = new Map<string, string>(globalTypes);
      owner.members.forEach(member => scopeTypes.set(
        normalizeIdentifier(member.name),
        member.isArray ? `${member.type}[]` : member.type
      ));
      method.parameters.forEach(parameter => scopeTypes.set(normalizeIdentifier(parameter.name), parameter.type));
      (method.locals || []).forEach(local => scopeTypes.set(
        normalizeIdentifier(local.name),
        local.isArray ? `${local.type}[]` : local.type
      ));
      const expressions = [
        ...method.statements.filter(statement => !isLingCppCommentLine(statement.text)),
        ...(method.locals || [])
          .filter(local => local.initialValue)
          .map(local => ({ line: local.line, text: local.initialValue || '' }))
      ];
      expressions.forEach(expression => arrayCommands.forEach(({ name, binding }) => {
        extractCommandInvocationArguments(expression.text, name).forEach(args => diagnostics.push(
          ...validateArrayCommandInvocation(name, binding, args, expression, scopeTypes, moduleContext, projectTypes)
        ));
      }));
    });
  });
  return diagnostics;
}

function validateArrayCommandInvocation(
  commandName: string,
  binding: ModuleCommandBinding,
  args: string[],
  expression: { line: number; text: string },
  scopeTypes: Map<string, string>,
  moduleContext: LingCppModuleContext | undefined,
  projectTypes?: LingCppProjectTypeContext
): LingCppDiagnostic[] {
  const parameters = binding.parameters || [];
  const signature = `${commandName}(${parameters.map(parameter => parameter.name).join(', ')})`;
  // 可选参数可以省略（C++ 运行时侧有默认值），变参命令不设上限：只校验实参个数落在合法区间内。
  const requiredParameterCount = parameters.filter(parameter => !parameter.optional && parameter.variadic !== true).length;
  const variadicParameter = parameters.find(parameter => parameter.variadic === true);
  const maxParameterCount = variadicParameter ? Number.POSITIVE_INFINITY : parameters.length;
  if (args.length < requiredParameterCount || args.length > maxParameterCount) {
    const expectedText = maxParameterCount === Number.POSITIVE_INFINITY
      ? `至少 ${requiredParameterCount} 个`
      : requiredParameterCount === maxParameterCount ? `${parameters.length} 个` : `${requiredParameterCount} 到 ${parameters.length} 个`;
    return [createDiagnostic(
      'error', expression.line, expression.text,
      `命令 ${commandName} 需要 ${expectedText}参数（可选参数可以省略），实际传入 ${args.length} 个。`,
      `请按 ${signature} 的签名调用。`
    )];
  }

  const arrayIndex = parameters.findIndex(parameter => parameter.type === 'array');
  const arrayParameterName = parameters[arrayIndex]?.name || '数组';
  const arrayArgument = (args[arrayIndex] || '').trim();
  // 项目 C++ 源码库的数组形参按 const 引用输入（值语义，cppConstRefArray 标记），
  // 不适用模块数组命令的「就地出参、必须传已声明数组变量」校验。
  if (parameters[arrayIndex]?.cppConstRefArray === true) {
    return [];
  }
  if (!/^[\p{L}_][\p{L}\p{N}_]*(?:\s*\.\s*[\p{L}_][\p{L}\p{N}_]*)*$/u.test(arrayArgument)) {
    return [createDiagnostic(
      'error', expression.line, expression.text,
      `命令 ${commandName} 的参数 ${arrayParameterName} 必须是数组变量本身。`,
      '数组命令会就地读写传入的数组，只能传变量名或记录字段，不能传命令结果、下标或其它表达式。'
    )];
  }

  const arrayType = inferLingCppExpressionType(arrayArgument, scopeTypes, moduleContext, new Map(), projectTypes);
  if (!arrayType) {
    return [createDiagnostic(
      'error', expression.line, expression.text,
      `命令 ${commandName} 的参数 ${arrayParameterName} 引用了未声明的 ${arrayArgument}。`,
      '请先在局部变量表、程序集变量表或项目全局变量表中声明该数组。'
    )];
  }
  if (!isLingCppArrayParameterType(arrayType)) {
    return [createDiagnostic(
      'error', expression.line, expression.text,
      `${arrayArgument} 的类型是 ${arrayType}，不是数组，不能传给 ${commandName}。`,
      '请在声明时打开“数组”开关（类型后写 []），或改用对应的标量命令。'
    )];
  }

  const elementType = getLingCppParameterElementType(arrayType);
  const diagnostics: LingCppDiagnostic[] = [];
  parameters.forEach((parameter, index) => {
    if (parameter.type !== 'arrayElement') return;
    const actualType = inferLingCppExpressionType(args[index] || '', scopeTypes, moduleContext, new Map(), projectTypes);
    if (!actualType || areLingCppTypesCompatible(elementType, actualType)) return;
    diagnostics.push(createDiagnostic(
      'error', expression.line, expression.text,
      `${arrayArgument} 的成员类型是 ${elementType}，参数 ${parameter.name} 不能使用 ${actualType}。`,
      `请传入 ${elementType} 值，或修改 ${arrayArgument} 的元素类型。`
    ));
  });
  return diagnostics;
}

/** 需要做实参类型比对的 binding 标量参数类型；控件引用/处理器/数组族/任意值/原始值各有专属语义与专属诊断，不在本检查范围。 */
const ARGUMENT_TYPE_CHECKED_PARAMETER_TYPES = new Set(['wideString', 'utf8String', 'int', 'longLong', 'double', 'float', 'bool', 'bytes', 'handle']);

/** 已知互不相容的常见实参类别 → 中文转换建议（与命令名、参数名一起拼进诊断）。 */
function getArgumentTypeConversionSuggestion(expected: string, actual: string, argumentText: string): string {
  if (expected === '文本型' && actual === '字节集') {
    return `先把字节集转成文本，例如 编码_字节集转文本(${argumentText}, "ANSI")；若该实参来自 字节集_到十六进制字节集(...)，直接改用 字节集_到十六进制文本(...) 一步得到文本。`;
  }
  if (expected === '字节集' && actual === '文本型') {
    return `先把文本编码成字节集，例如 字节集_从文本(${argumentText}) 或 编码_文本转字节集(${argumentText}, "UTF-8")。`;
  }
  if (expected === '文本型') {
    return `先转成文本再传入，例如 格式化文本("{}", ${argumentText})。`;
  }
  return `请传入 ${expected} 的实参，或先用对应转换命令把 ${actual} 转换过来。`;
}

/**
 * 模块命令实参类型诊断：形参声明类型与实参推导类型都已知且不相容时报 error，
 * 中文消息精确到命令、实参序号与形参名，range 精确到命令名所在的行列。
 * 生成器对文本型形参套 LingCppWideArg 之前依赖本诊断兜底：字节集等非文本实参
 * 必须在这里被拦下，而不是落到 MSVC 层报 C2665/C2660 错误恢复级联。
 */
/**
 * Pro 专享命令门禁（access: 'pro'）的唯一诊断实现：
 * 未授权调用在编辑器链路报 warning（proCommandEnforce 缺省）、在生成/构建链路报 error
 * （经生成器 blockingDiagnostics 阻断）。授权状态来自登录会话；未知状态按未授权处理（fail-closed）。
 * 多行文本块不透明行与 @ 内嵌 C++ 行不是 .lcpp 调用，先豁免再扫描（与实参类型诊断同口径）。
 */
function getModuleProCommandDiagnostics(
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  sourceLines: string[] = [],
  options?: LingCppSemanticDiagnosticOptions
): LingCppDiagnostic[] {
  if (!moduleContext) return [];
  if (isProAccessActive(options?.proCommandAuthorization)) return [];
  const proCommands = new Map<string, string>();
  getEnabledLingCppModuleContributions(moduleContext).forEach(module => {
    const moduleProOnly = isProOnlyModuleManifest(module.manifest);
    (module.manifest.bindings?.commands || []).forEach(binding => {
      const contribution = (module.manifest.contributes?.commands || []).find(command => command.name === binding.command);
      if (!moduleProOnly && binding.access !== 'pro' && contribution?.access !== 'pro') return;
      [binding.command, ...(contribution?.aliases || [])].forEach(name => {
        proCommands.set(normalizeIdentifier(name), binding.command);
      });
    });
  });
  if (proCommands.size === 0) return [];

  const owners = [
    ...program.classes.map(cls => ({ methods: cls.methods })),
    ...program.functionLibraries.map(library => ({ methods: library.methods }))
  ];
  const level = options?.proCommandEnforce ? 'error' : 'warning';
  const hint = '开通 Pro 后即可使用：可在 设置 → 账号 查看会员状态；赞助活动（截止 2026-12-12）累计满 ¥99 赠送一年 Pro、满 ¥199 转永久。';
  const diagnostics: LingCppDiagnostic[] = [];
  const seen = new Set<string>();
  owners.forEach(owner => {
    (owner.methods || []).forEach(method => {
      const expressions = [
        ...method.statements.filter(statement => !isLingCppCommentLine(statement.text) && !statement.endLine && !statement.text.trim().startsWith('@')),
        ...(method.locals || [])
          .filter(local => local.initialValue && !local.initialValue.trim().startsWith('@'))
          .map(local => ({ line: local.line, text: local.initialValue || '' }))
      ];
      expressions.forEach(expression => {
        const scanText = sourceLines[expression.line - 1] ?? expression.text;
        collectLineInvocations(scanText).forEach(invocation => {
          const commandName = proCommands.get(normalizeIdentifier(invocation.name));
          if (!commandName) return;
          const key = `${expression.line}:${invocation.start}:${commandName}`;
          if (seen.has(key)) return;
          seen.add(key);
          diagnostics.push({
            id: `${PRO_COMMAND_DIAGNOSTIC_ID_PREFIX}unauthorized`,
            level,
            line: expression.line,
            range: { startLine: expression.line, startColumn: invocation.start + 1, endLine: expression.line, endColumn: invocation.end + 1 },
            codeSnippet: scanText,
            message: `「${commandName}」是 Pro 专享命令：当前账号未开通 Pro 会员，${level === 'error' ? '构建已被阻止' : '构建时将被阻止'}。`,
            suggestion: hint
          });
        });
      });
    });
  });
  return diagnostics;
}

function getModuleCommandArgumentTypeDiagnostics(
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  constants: LingCppConstant[],
  globals: LingCppGlobalVariable[],
  projectTypes?: LingCppProjectTypeContext,
  sourceLines: string[] = []
): LingCppDiagnostic[] {
  const commandBindings = new Map<string, ModuleCommandBinding>();
  getEnabledLingCppModuleContributions(moduleContext).forEach(module => {
    (module.manifest.bindings?.commands || []).forEach(binding => {
      if (!(binding.parameters || []).some(parameter => ARGUMENT_TYPE_CHECKED_PARAMETER_TYPES.has(parameter.type))) return;
      const contribution = (module.manifest.contributes?.commands || []).find(command => command.name === binding.command);
      [binding.command, ...(contribution?.aliases || [])].forEach(name => {
        const key = normalizeIdentifier(name);
        if (!commandBindings.has(key)) commandBindings.set(key, binding);
      });
    });
  });
  if (commandBindings.size === 0) return [];

  const moduleTypeCategories = buildModuleTypeCategories(moduleContext);
  const moduleTypeNames = new Set<string>(
    (moduleContext?.enabledModules || []).flatMap(module => (module.manifest.contributes?.types || []).map(type => normalizeIdentifier(type.name)))
  );
  const globalTypes = projectSymbolTypes(constants, globals);
  const owners: Array<{ members: LingCppClass['members']; methods: LingCppClass['methods'] }> = [
    ...program.classes.map(cls => ({ members: cls.members, methods: cls.methods })),
    ...program.functionLibraries.map(library => ({ members: [], methods: library.methods }))
  ];

  const diagnostics: LingCppDiagnostic[] = [];
  owners.forEach(owner => {
    owner.methods.forEach(method => {
      const baseScopeTypes = new Map<string, string>(globalTypes);
      owner.members.forEach(member => baseScopeTypes.set(
        normalizeIdentifier(member.name),
        member.isArray ? `${member.type}[]` : member.type
      ));
      method.parameters.forEach(parameter => baseScopeTypes.set(normalizeIdentifier(parameter.name), parameter.type));
      const orderedLocals = [...(method.locals || [])].sort((left, right) => left.line - right.line);
      // 多行文本块内容不透明、@ 行是内嵌 C++：两者都不是 .lcpp 调用，先豁免再扫描。
      const expressions = [
        ...method.statements.filter(statement => !isLingCppCommentLine(statement.text) && !statement.endLine && !statement.text.trim().startsWith('@')),
        ...(method.locals || [])
          .filter(local => local.initialValue && !local.initialValue.trim().startsWith('@'))
          .map(local => ({ line: local.line, text: local.initialValue || '' }))
      ];
      expressions.forEach(expression => {
        const scopeTypes = new Map<string, string>(baseScopeTypes);
        orderedLocals
          .filter(local => local.line < expression.line)
          .forEach(local => scopeTypes.set(normalizeIdentifier(local.name), local.isArray ? `${local.type}[]` : local.type));
        // 列号必须基于原始行（含缩进）计算：statement.text 去掉了行首空白，直接扫描会偏移列号。
        const scanText = sourceLines[expression.line - 1] ?? expression.text;
        collectLineInvocations(scanText).forEach(invocation => {
          const binding = commandBindings.get(normalizeIdentifier(invocation.name));
          if (!binding) return;
          (binding.parameters || []).forEach((parameter, index) => {
            if (!ARGUMENT_TYPE_CHECKED_PARAMETER_TYPES.has(parameter.type)) return;
            const argumentText = (invocation.args[index] || '').trim();
            if (!argumentText) return;
            const expectedType = normalizeLingCppValueType(parameter.type);
            if (!expectedType) return;
            const actualType = inferLingCppExpressionType(argumentText, scopeTypes, moduleContext, new Map(), projectTypes);
            // 「当前窗口」等设计器伪类型与未知类型一律跳过：生成器对它们有专属处理，不能凭中文类型表下结论。
            if (!actualType || actualType === '控件容器') return;
            const actualCategory = lingCppTypeCategory(actualType, moduleTypeCategories);
            // 句柄/整数形参的 ABI 是标量：整数类实参（窗口_取自身句柄() 结果）与模块公开类型实参
            // （线程任务、SQLite连接 等句柄值）都是既有合法写法，不按中文类型名误报。
            if (
              (parameter.type === 'handle' || parameter.type === 'longLong' || parameter.type === 'int')
              && (actualCategory === 'integer' || moduleTypeNames.has(normalizeIdentifier(actualType)))
            ) return;
            if (areLingCppTypesCompatible(expectedType, actualType, moduleTypeCategories)) return;
            const snippet = scanText.slice(invocation.start, invocation.end) || expression.text;
            diagnostics.push({
              id: `lingcpp-argument-type-${invocation.name}-${expression.line}-${index}`,
              line: expression.line,
              range: {
                startLine: expression.line,
                startColumn: invocation.start + 1,
                endLine: expression.line,
                endColumn: invocation.start + invocation.name.length + 1
              },
              level: 'error',
              message: `命令 ${invocation.name} 第 ${index + 1} 个实参类型不符：形参「${parameter.name}」要求 ${expectedType}，实参是 ${actualType}。`,
              codeSnippet: snippet,
              suggestion: getArgumentTypeConversionSuggestion(expectedType, actualType, argumentText)
            });
          });
        });
      });
    });
  });
  return diagnostics;
}

/** 有损隐式转换的提示文案：只覆盖既有「不能把 X 赋值给 Y」error 检查不拦的同类别窄化
 * （长整数→整数溢出、整数→字节回绕、双精度→单精度掉精度）；小数→整数已由该 error 覆盖，不重复报告。 */
function matchLossyConversionHint(
  targetType: string,
  valueType: string,
  moduleTypeCategories: LingCppModuleTypeCategories,
  valueText: string
): { message: string; suggestion: string } | undefined {
  const targetCategory = lingCppTypeCategory(targetType, moduleTypeCategories);
  const valueCategory = lingCppTypeCategory(valueType, moduleTypeCategories);
  if (targetCategory === 'integer' && valueCategory === 'decimal') return undefined;
  if (targetType === '整数型' && valueType === '长整数型') {
    return {
      message: '把长整数型（64 位）赋给整数型（32 位）在数值超出 ±2147483647 时会被静默截断。',
      suggestion: '变量改用 长整数型，或确认数值范围不会超界后忽略本提示。'
    };
  }
  if (targetType === '字节型' && targetCategory === 'integer' && valueCategory === 'integer') {
    return {
      message: `把 ${valueType} 赋给字节型只保留低 8 位（0～255 之外的值会回绕）。`,
      suggestion: '如需按位截取请显式写 位_取字节(数值, 0)；确认只取低 8 位可忽略本提示。'
    };
  }
  if (targetCategory === 'decimal' && valueCategory === 'decimal' && targetType === '单精度小数型'
    && (valueType === '双精度小数型' || valueType === '小数型')) {
    // 数值字面量是单精度变量的常规初始化写法，逐处提示只会制造噪音；只对双精度表达式/变量提示。
    if (/^-?\d+(?:\.\d+)?$/u.test(valueText.trim())) return undefined;
    return {
      message: '把双精度小数型赋给单精度小数型会损失精度（有效数字从约 15 位降到 7 位）。',
      suggestion: '变量改用 双精度小数型 或 小数型，或确认精度要求后忽略本提示。'
    };
  }
  return undefined;
}

/**
 * 有损隐式转换警告（编辑期 warning，不参与任何构建门禁）：
 * `目标 = 表达式` 与 `局部 声明 = 初值` 中，同类别窄化（长整数→整数溢出、整数→字节回绕、
 * 双精度→单精度掉精度）给出中文提示；小数→整数这类跨类别赋值由既有 error 级赋值检查报告，不重复。
 * 只在两侧类型都可信（变量/字面量/已知命令返回）时报告，一行最多一条；@ 行、多行文本块与
 * 控件容器伪类型一律跳过——生成器对它们有专属处理，不能凭中文类型表下结论。
 */
function getLossyImplicitConversionDiagnostics(
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  constants: LingCppConstant[],
  globals: LingCppGlobalVariable[],
  projectTypes?: LingCppProjectTypeContext,
  sourceLines: string[] = []
): LingCppDiagnostic[] {
  const moduleTypeCategories = buildModuleTypeCategories(moduleContext);
  const globalTypes = projectSymbolTypes(constants, globals);
  const owners: Array<{ members: LingCppClass['members']; methods: LingCppClass['methods'] }> = [
    ...program.classes.map(cls => ({ members: cls.members, methods: cls.methods })),
    ...program.functionLibraries.map(library => ({ members: [], methods: library.methods }))
  ];
  const assignmentRe = /^([\p{L}_][\p{L}\p{N}_.]*(?:\s*\[[^\]]+\])?)\s*=(?![=])\s*(.+)$/u;
  // 控制流行（如果/循环/返回等）不是赋值，先按关键字排除，避免把条件里的 == 误拆。
  const controlFlowRe = /^(?:如果|否则|计次循环|判断循环|当循环|先判断后循环|选择|分支|默认|返回|跳出|继续循环|尝试|捕获|最终|抛出|结束)/u;

  const diagnostics: LingCppDiagnostic[] = [];
  const reportedLines = new Set<number>();
  owners.forEach(owner => {
    owner.methods.forEach(method => {
      const baseScopeTypes = new Map<string, string>(globalTypes);
      owner.members.forEach(member => baseScopeTypes.set(
        normalizeIdentifier(member.name),
        member.isArray ? `${member.type}[]` : member.type
      ));
      method.parameters.forEach(parameter => baseScopeTypes.set(normalizeIdentifier(parameter.name), parameter.type));
      const orderedLocals = [...(method.locals || [])].sort((left, right) => left.line - right.line);
      const consider = (
        line: number,
        targetText: string,
        targetDeclaredType: string | undefined,
        valueText: string,
        scopeTypes: Map<string, string>
      ) => {
        if (reportedLines.has(line) || !valueText || valueText.trim().startsWith('@')) return;
        const targetType = targetDeclaredType
          ? normalizeLingCppValueType(targetDeclaredType)
          : normalizeLingCppValueType(inferLingCppExpressionType(targetText, scopeTypes, moduleContext, new Map(), projectTypes));
        const valueType = normalizeLingCppValueType(inferLingCppExpressionType(valueText, scopeTypes, moduleContext, new Map(), projectTypes));
        if (!targetType || !valueType || targetType === valueType) return;
        if (targetType === '控件容器' || valueType === '控件容器') return;
        if (isLingCppArrayParameterType(targetType) || isLingCppArrayParameterType(valueType)) return;
        const hint = matchLossyConversionHint(targetType, valueType, moduleTypeCategories, valueText);
        if (!hint) return;
        reportedLines.add(line);
        const rawLine = sourceLines[line - 1] || `${targetText} = ${valueText}`;
        diagnostics.push({
          id: `lingcpp-lossy-conversion-${line}`,
          line,
          range: { startLine: line, startColumn: 1, endLine: line, endColumn: rawLine.length + 1 },
          level: 'warning',
          message: hint.message,
          codeSnippet: rawLine.trim(),
          suggestion: hint.suggestion
        });
      };
      method.statements.forEach(statement => {
        // 多行文本块内容不透明（endLine 标记）、注释与 @ 行不是 .lcpp 赋值，先豁免再匹配。
        if (isLingCppCommentLine(statement.text) || statement.endLine) return;
        const assignment = statement.text.match(assignmentRe);
        if (!assignment || controlFlowRe.test(statement.text)) return;
        const scopeTypes = new Map<string, string>(baseScopeTypes);
        orderedLocals
          .filter(local => local.line < statement.line)
          .forEach(local => scopeTypes.set(normalizeIdentifier(local.name), local.isArray ? `${local.type}[]` : local.type));
        consider(statement.line, assignment[1] || '', undefined, (assignment[2] || '').trim(), scopeTypes);
      });
      orderedLocals.forEach(local => {
        if (!local.initialValue || local.initialValue.trim().startsWith('@')) return;
        const scopeTypes = new Map<string, string>(baseScopeTypes);
        orderedLocals
          .filter(other => other.line < local.line)
          .forEach(other => scopeTypes.set(normalizeIdentifier(other.name), other.isArray ? `${other.type}[]` : other.type));
        consider(local.line, local.name, local.type, local.initialValue.trim(), scopeTypes);
      });
    });
  });
  return diagnostics;
}

/** 未知命令白名单查找键：与别名表同口径（ASCII 折叠小写，中文原样）。 */
function unknownCommandKey(name: string): string {
  return normalizeIdentifier(name).toLocaleLowerCase();
}

/** 近似命令名建议：编辑距离 ≤2 的最近已知命令（「文本_取左」→「文本_取左边」级别）。 */
function nearestKnownCommandName(name: string, knownNames: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  const target = Array.from(name);
  for (const candidate of knownNames) {
    if (Math.abs(candidate.length - name.length) > 2) continue;
    const source = Array.from(candidate);
    const previous = new Array<number>(source.length + 1);
    const current = new Array<number>(source.length + 1);
    for (let j = 0; j <= source.length; j += 1) previous[j] = j;
    for (let i = 1; i <= target.length; i += 1) {
      current[0] = i;
      for (let j = 1; j <= source.length; j += 1) {
        current[j] = Math.min(
          previous[j]! + 1,
          current[j - 1]! + 1,
          previous[j - 1]! + (target[i - 1] === source[j - 1] ? 0 : 1)
        );
      }
      for (let j = 0; j <= source.length; j += 1) previous[j] = current[j]!;
    }
    const distance = previous[source.length]!;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return bestDistance <= 2 ? best : undefined;
}

/**
 * 未知命令准入（options.enableUnknownCommandAdmission）：调用名不在「启用模块命令 ∪
 * 生成器运行时符号 ∪ 本窗口类子程序」白名单内时报 error——生成器会把它原样输出成裸 C++ 调用，
 * MSVC 必然报 C3861，必须在生成期给出中文诊断与修法（实踩：文本_取左 静默生成裸调用）。
 * 仅报告含中文的命令名：纯 ASCII 调用视为 C++ 互操作（@ 行与系统 API），放行以免误拦。
 * 限定调用（功能库.功能 / 控件名.成员）由前置点号识别后跳过，归功能库既有诊断负责。
 */
function getUnknownCommandDiagnostics(
  program: LingCppProgram,
  moduleContext: LingCppModuleContext | undefined,
  projectFunctions: LingCppProjectFunctionContext | undefined,
  sourceLines: string[],
  options?: LingCppSemanticDiagnosticOptions
): LingCppDiagnostic[] {
  if (!moduleContext || !options?.enableUnknownCommandAdmission) return [];
  const enabledModules = getEnabledLingCppModuleContributions(moduleContext);
  const knownCommands = new Set<string>();
  const commandOwnerModules = new Map<string, string>();
  const collectModuleCommands = (module: InstalledModule, toKnown: boolean, recordOwner: boolean) => {
    (module.manifest.contributes?.commands || []).forEach(command => {
      [command.name, ...(command.aliases || [])].forEach(alias => {
        const key = unknownCommandKey(alias);
        if (toKnown) knownCommands.add(key);
        if (recordOwner && !commandOwnerModules.has(key)) {
          commandOwnerModules.set(key, module.manifest.name || module.manifest.id);
        }
      });
    });
  };
  enabledModules.forEach(module => collectModuleCommands(module, true, false));
  (moduleContext.availableModules || []).forEach(module => {
    const isEnabled = enabledModules.some(enabled => enabled.manifest.id === module.manifest.id);
    if (!isEnabled) collectModuleCommands(module, false, true);
  });
  CORE_RUNTIME_CALL_NAMES.forEach(name => knownCommands.add(unknownCommandKey(name)));
  // 控件_*/窗口_* 事件上下文命令与 到文本/格式化文本 等核心语言命令经 UI 后端契约通道解析，
  // 不依赖启用模块（自绘按钮镜像用例：enabledModules 为空时 控件_设置文本 仍生成 SetWindowTextW）。
  NEW_EMOJI_WIN32_BASIC_COMMANDS.forEach(name => knownCommands.add(unknownCommandKey(name)));
  // 连续赋值等语言级语句长着调用样（连续赋值(0, a, b)），但生成器按语句展开为赋值序列，
  // 不存在同名运行时符号；必须在这里豁免，否则会被未知命令准入误拦。
  const languageStatementCallKeys = new Set(LING_CPP_LANGUAGE_STATEMENT_CALL_NAMES.map(name => unknownCommandKey(name)));

  const classMethodNames = new Map<string, Set<string>>(
    program.classes.map(cls => [normalizeIdentifier(cls.name), new Set(cls.methods.map(method => normalizeIdentifier(method.name)))])
  );
  const libraryEntries = new Map<string, { name: string; methods: Set<string> }>();
  const registerLibrary = (name: string, methods: Array<{ name: string }>) => {
    const key = normalizeIdentifier(name);
    const entry = libraryEntries.get(key) || { name, methods: new Set<string>() };
    methods.forEach(method => entry.methods.add(normalizeIdentifier(method.name)));
    libraryEntries.set(key, entry);
  };
  (projectFunctions?.libraries || []).forEach(library => registerLibrary(library.name, library.methods || []));
  program.functionLibraries.forEach(library => registerLibrary(library.name, library.methods));

  const knownNameList = [...knownCommands];
  const diagnostics: LingCppDiagnostic[] = [];
  const reported = new Set<string>();
  const owners: Array<{ className?: string; libraryName?: string; methods: LingCppMethod[] }> = [
    ...program.classes.map(cls => ({ className: cls.name, methods: cls.methods })),
    ...program.functionLibraries.map(library => ({ libraryName: library.name, methods: library.methods }))
  ];
  owners.forEach(owner => {
    owner.methods.forEach(method => {
      // 与实参类型诊断同口径：跳过注释行、多行文本块（不透明）与 @ 内嵌 C++ 行。
      const expressions = [
        ...method.statements.filter(statement => !isLingCppCommentLine(statement.text) && !statement.endLine && !statement.text.trim().startsWith('@')),
        ...(method.locals || [])
          .filter(local => local.initialValue && !local.initialValue.trim().startsWith('@'))
          .map(local => ({ line: local.line, text: local.initialValue || '' }))
      ];
      expressions.forEach(expression => {
        // 列号基于原始行（含缩进），与实参类型诊断同一取法。
        const scanText = sourceLines[expression.line - 1] ?? expression.text;
        collectLineInvocations(scanText).forEach(invocation => {
          const name = invocation.name;
          if (!name || !/[\u4e00-\u9fff]/u.test(name)) return;
          if (LING_CPP_KEYWORDS.includes(name)) return;
          // 条件连词后跟「(」是合法形态（`值 != "" 且 (计时刻) > 4000`、`非(表达式)`）：
          // 生成端按二元运算符拆分翻译，不能当成未知命令调用阻断（曾误拦 douyin-toolbox）。
          if (LING_CPP_LOGICAL_OPERATOR_NAMES.includes(name)) return;
          if (scanText.slice(Math.max(0, invocation.start - 1), invocation.start) === '.') return;
          const key = unknownCommandKey(name);
          if (knownCommands.has(key)) return;
          if (languageStatementCallKeys.has(key)) return;
          if (owner.className && classMethodNames.get(normalizeIdentifier(owner.className))?.has(normalizeIdentifier(name))) return;
          const dedupeKey = `${expression.line}:${key}`;
          if (reported.has(dedupeKey)) return;
          reported.add(dedupeKey);
          const nearest = nearestKnownCommandName(name, knownNameList);
          const nearHint = nearest ? `是否想用「${nearest}」？` : '';
          const libraryOwner = [...libraryEntries.values()].find(entry => entry.methods.has(normalizeIdentifier(name)));
          if (libraryOwner) {
            diagnostics.push({
              id: `lingcpp-unknown-command-${key}-${expression.line}`,
              line: expression.line,
              level: 'error',
              message: `「${name}」是功能库「${libraryOwner.name}」的功能，必须以「${libraryOwner.name}.${name}(...)」限定调用。`,
              codeSnippet: scanText.slice(invocation.start, invocation.end) || expression.text,
              suggestion: `请改为 ${libraryOwner.name}.${name}(...)；不加限定会生成裸 C++ 调用并报 C3861 找不到标识符。${nearHint}`
            });
            return;
          }
          const classOwner = program.classes.find(cls => cls.name !== owner.className && classMethodNames.get(normalizeIdentifier(cls.name))?.has(normalizeIdentifier(name)));
          if (classOwner) {
            diagnostics.push({
              id: `lingcpp-unknown-command-${key}-${expression.line}`,
              line: expression.line,
              level: 'error',
              message: `「${name}」是窗口类「${classOwner.name}」的成员，不能从${owner.className ? `窗口类「${owner.className}」` : '功能库'}内调用。`,
              codeSnippet: scanText.slice(invocation.start, invocation.end) || expression.text,
              suggestion: `跨窗口类调用生成的 C++ 无法编译；请把共用逻辑下沉到功能库，再以「功能库名.功能(...)」形式调用。${nearHint}`
            });
            return;
          }
          const ownerModule = commandOwnerModules.get(key);
          if (ownerModule) {
            diagnostics.push({
              id: `lingcpp-unknown-command-${key}-${expression.line}`,
              line: expression.line,
              level: 'error',
              message: `未知的命令「${name}」：它属于模块「${ownerModule}」，但该模块在当前项目未启用。`,
              codeSnippet: scanText.slice(invocation.start, invocation.end) || expression.text,
              suggestion: `请在解决方案树或模块面板启用「${ownerModule}」后重试。${nearHint}`
            });
            return;
          }
          diagnostics.push({
            id: `lingcpp-unknown-command-${key}-${expression.line}`,
            line: expression.line,
            level: 'error',
            message: `未知的命令「${name}」：生成器会把它原样输出为 C++ 裸调用，编译必然报 C3861 找不到标识符。`,
            codeSnippet: scanText.slice(invocation.start, invocation.end) || expression.text,
            suggestion: `${nearHint}请核对命令名拼写（可用 lingbuilder.module.info 查询模块命令表）；自定义逻辑请定义为本窗口子程序或功能库功能。`
          });
        });
      });
    });
  });
  return diagnostics;
}

function extractCommandInvocationArguments(source: string, commandName: string): string[][] {
  if (!commandName) return [];
  const escaped = commandName.replace(/[.*?+{}()[\]\\]/g, '\\$&');
  // 命令名前必须是非标识符字符：否则 NE_显示消息框 会被当作 显示消息框 的调用（子串误匹配）。
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}\\s*[（(]`, 'gu');
  const invocations: string[][] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(source)) !== null) {
    const openIndex = pattern.lastIndex - 1;
    const closing = source[openIndex] === '（' ? '）' : ')';
    let quote: '"' | '“' | null = null;
    let escapedCharacter = false;
    let depth = 1;
    let endIndex = openIndex + 1;

    for (; endIndex < source.length; endIndex += 1) {
      const character = source[endIndex];
      if (quote) {
        if (escapedCharacter) {
          escapedCharacter = false;
          continue;
        }
        if (character === '\\' && quote === '"') {
          escapedCharacter = true;
          continue;
        }
        if ((quote === '"' && character === '"') || (quote === '“' && character === '”')) quote = null;
        continue;
      }
      if (character === '"' || character === '“') {
        quote = character;
        continue;
      }
      if (character === source[openIndex]) depth += 1;
      if (character === closing) {
        depth -= 1;
        if (depth === 0) break;
      }
    }

    if (depth !== 0) continue;
    invocations.push(splitModuleCallArguments(source.slice(openIndex + 1, endIndex)));
    pattern.lastIndex = endIndex + 1;
  }
  return invocations;
}

function splitModuleCallArguments(raw: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: '"' | '“' | null = null;
  let escapedCharacter = false;
  let depth = 0;

  for (const character of raw) {
    if (quote) {
      current += character;
      if (escapedCharacter) {
        escapedCharacter = false;
      } else if (character === '\\' && quote === '"') {
        escapedCharacter = true;
      } else if ((quote === '"' && character === '"') || (quote === '“' && character === '”')) {
        quote = null;
      }
      continue;
    }
    if (character === '"' || character === '“') {
      quote = character;
      current += character;
      continue;
    }
    if (character === '(' || character === '（' || character === '[' || character === '【' || character === '{') depth += 1;
    if (character === ')' || character === '）' || character === ']' || character === '】' || character === '}') depth = Math.max(0, depth - 1);
    if ((character === ',' || character === '，') && depth === 0) {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += character;
  }
  if (current.trim() || args.length > 0) args.push(current.trim());
  return args;
}

function parseStringLiteralArgument(value?: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\"/gu, '"').trim() || undefined;
  }
  if (trimmed.startsWith('“') && trimmed.endsWith('”')) {
    return trimmed.slice(1, -1).trim() || undefined;
  }
  return undefined;
}

function selectDesignerWindows(project: LingWindowProject, source: string, filePath?: string, sourceClassNames?: ReadonlySet<string>): LingWindowModel[] {
  const associatedFile = extractAssociatedDesignerFile(source);
  if (associatedFile) {
    const byDesignerFile = project.windows.filter(win => normalizePathName(win.fileName) === normalizePathName(associatedFile));
    if (byDesignerFile.length > 0) return byDesignerFile;
  }

  const classNames = sourceClassNames || new Set(parseLingCpp(source).program.classes.map(cls => normalizeIdentifier(cls.name)));
  const byClass = project.windows.filter(win => classNames.has(normalizeIdentifier(win.className)));
  if (byClass.length > 0) return byClass;

  const normalizedPath = filePath?.replace(/\\/g, '/').toLowerCase();
  if (!normalizedPath) return project.windows;

  const byPath = project.windows.filter(win => {
    const classSourceName = `${win.className}.lcpp`.toLowerCase();
    const xmlSourceName = win.fileName.replace(/\.xml$/i, '.lcpp').toLowerCase();
    return normalizedPath.endsWith(classSourceName) || normalizedPath.endsWith(xmlSourceName);
  });
  // 功能库等非窗口绑定源码（如 src/功能库/*.lcpp：无 类 声明、路径不以 <窗口类名>.lcpp 结尾）
  // 不归属任何单一窗口，按项目全部窗口解析——与生成器运行期按名解析一致；
  // 返回空集会把这类源码的全部控件引用误报成「不属于当前源码关联的窗口」（F5 构建 cdp-client-showcase 实锤）。
  return byPath.length > 0 ? byPath : project.windows;
}

function isDesignerControlMethodDiagnostic(
  diagnostic: LingCppDiagnostic,
  source: string,
  designerProject?: LingWindowProject,
  filePath?: string
): boolean {
  if (!designerProject || !diagnostic.message.startsWith('找不到功能库“')) return false;
  const lines = splitLines(source);
  const lineIndex = Math.max(0, diagnostic.line - 1);
  const nearbySource = lines.slice(Math.max(0, lineIndex - 1), lineIndex + 2).join('\n');
  const candidates = [diagnostic.codeSnippet || '', nearbySource];
  const calls = candidates.flatMap(candidate => [...candidate.matchAll(/([\p{L}_][\p{L}\p{N}_]*)\s*\.\s*([\p{L}_][\p{L}\p{N}_]*)\s*[（(]/gu)]);
  const imageControlNames = new Set(selectDesignerWindows(designerProject, source, filePath)
    .flatMap(window => window.controls)
    .filter(control => control.type === 'Image')
    .map(control => normalizeIdentifier(control.name)));
  if (calls.length === 0) return false;
  const call = calls.find(match => match[2] === '设置图片');
  if (!call?.[1]) return false;
  return imageControlNames.has(normalizeIdentifier(call[1]));
}

function collectDesignerEventBindings(windows: LingWindowModel[], resources: LingDesignerResource[] = []) {
  const windowIds = new Set(windows.map(window => window.id));
  const resourceBindings = resources
    .filter((resource): resource is LingFileDialogResource => resource.type === 'FileDialog' && windowIds.has(resource.ownerWindowId))
    .flatMap(resource => {
      const ownerWindow = windows.find(window => window.id === resource.ownerWindowId);
      if (!ownerWindow) return [];
      return [
        ['FilesSelected', resource.filesSelectedHandler],
        ['FilesDropped', resource.filesDroppedHandler],
        ['Cancelled', resource.cancelledHandler]
      ].flatMap(([eventName, handlerName]) => handlerName?.trim() ? [{
        handlerName: handlerName.trim(),
        className: ownerWindow.className,
        controlName: resource.name,
        controlId: resource.id,
        eventName,
        windowId: ownerWindow.id
      }] : []);
    });
  const clockBindings = resources
    .filter((resource): resource is LingClockResource => resource.type === 'Clock' && windowIds.has(resource.ownerWindowId))
    .flatMap(resource => {
      const ownerWindow = windows.find(window => window.id === resource.ownerWindowId);
      if (!ownerWindow) return [];
      return resource.periodHandler?.trim() ? [{
        handlerName: resource.periodHandler.trim(),
        className: ownerWindow.className,
        controlName: resource.name,
        controlId: resource.id,
        eventName: 'Elapsed',
        windowId: ownerWindow.id
      }] : [];
    });
  const menuResourceBindings = resources
    .filter((resource): resource is LingMenuResource => (resource.type === 'ContextMenu' || resource.type === 'PopupMenu') && windowIds.has(resource.ownerWindowId))
    .flatMap(resource => {
      const ownerWindow = windows.find(window => window.id === resource.ownerWindowId);
      if (!ownerWindow) return [];
      return resource.items.flatMap(item => item.selectedHandler?.trim() ? [{
        handlerName: item.selectedHandler.trim(),
        className: ownerWindow.className,
        controlName: `${resource.name}.${item.label}`,
        controlId: `${resource.id}:${item.id}`,
        eventName: 'ItemSelected',
        windowId: ownerWindow.id
      }] : []);
    });
  // 属性页是项目级资源，没有 ownerWindowId；生成器把「属性被应用」派发进每个窗口，
  // 这里按首个页面模板窗口（缺省为第一个窗口）报告一次，避免多窗口重复提示。
  const propertySheetBindings = resources
    .filter((resource): resource is LingPropertySheetResource => resource.type === 'PropertySheet')
    .flatMap(resource => {
      const handlerName = resource.appliedHandler?.trim();
      if (!handlerName) return [];
      const templateWindowId = resource.pages.find(page => page.sourceWindowId && windowIds.has(page.sourceWindowId))?.sourceWindowId;
      const ownerWindow = windows.find(window => window.id === templateWindowId) || windows[0];
      if (!ownerWindow) return [];
      return [{
        handlerName,
        className: ownerWindow.className,
        controlName: resource.name,
        controlId: resource.id,
        eventName: 'Applied',
        windowId: ownerWindow.id
      }];
    });
  const windowBindings = windows
    .flatMap(win => {
      const controlBindings = win.controls.flatMap(control =>
        Object.entries(control.events || {}).map(([eventName, handlerName]) => ({
          handlerName,
          className: win.className,
          controlName: control.name,
          controlId: control.id,
          eventName,
          windowId: win.id
        }))
      );
      const menuBindings = Object.entries(win.menuEvents || {}).map(([eventName, handlerName]) => ({
        handlerName,
        className: win.className,
        controlName: win.title || win.className,
        controlId: undefined,
        eventName,
        windowId: win.id
      }));
      const windowBindings = Object.entries(win.events || {})
        .filter(([, handlerName]) => handlerName.trim())
        .map(([eventName, handlerName]) => ({
          handlerName,
          className: win.className,
          controlName: win.title || win.className,
          controlId: undefined,
          eventName,
          windowId: win.id
        }));
      return [...controlBindings, ...menuBindings, ...windowBindings];
    });
  return [...windowBindings, ...resourceBindings, ...clockBindings, ...menuResourceBindings, ...propertySheetBindings];
}

function extractAssociatedDesignerFile(source: string): string | undefined {
  return source.match(/(?:关联设计文件|DesignerFile)\s*=\s*["']([^"']+\.xml)["']/iu)?.[1]?.trim();
}

function findWindowEventMatch(handlerName: string, className: string, windows: LingWindowModel[]): LingWindowModel | undefined {
  const normalizedHandler = normalizeIdentifier(handlerName);
  const isBareWindowEvent = WINDOW_EVENT_DEFINITIONS.some(definition => [
    definition.name,
    definition.label,
    definition.handlerSuffix
  ].some(alias => normalizeIdentifier(alias) === normalizedHandler));
  if (isBareWindowEvent) {
    return windows.find(win => normalizeIdentifier(win.className) === normalizeIdentifier(className)) || windows[0];
  }
  return windows.find(win => {
    const normalizedClass = normalizeIdentifier(className || win.className);
    const normalizedWindowClass = normalizeIdentifier(win.className);
    const normalizedTitle = normalizeIdentifier(win.title || '');
    const normalizedHandlerPrefix = normalizedHandler.split('_')[0] || '';
    return normalizedHandlerPrefix === normalizedClass
      || normalizedHandlerPrefix === normalizedWindowClass
      || normalizedHandlerPrefix === normalizedTitle
      || normalizedHandler.startsWith(`${normalizedClass}_`)
      || normalizedHandler.startsWith(normalizedClass)
      || normalizedHandler.startsWith(`${normalizedWindowClass}_`)
      || normalizedHandler.startsWith(normalizedWindowClass);
  });
}

function normalizePathName(value: string): string {
  return value.replace(/\\/g, '/').split('/').pop()?.toLowerCase() || value.toLowerCase();
}

function findClassEndLines(lines: string[]): Map<number, number> {
  return findPairedLines(lines, isClassStart, isClassEnd);
}

function findMethodEndLines(lines: string[]): Map<number, number> {
  const ranges = new Map<number, number>();
  let activeMethodLine: number | null = null;
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (activeMethodLine && (isMethodStart(trimmed) || isAccessLine(trimmed) || isClassEnd(trimmed) || isFunctionLibraryEnd(trimmed))) {
      ranges.set(activeMethodLine, Math.max(activeMethodLine, lineNumber - 1));
      activeMethodLine = null;
    }
    if (isMethodStart(trimmed)) activeMethodLine = lineNumber;
  });
  if (activeMethodLine) ranges.set(activeMethodLine, lines.length);
  return ranges;
}

function findPairedLines(lines: string[], isStart: (line: string) => boolean, isEnd: (line: string) => boolean): Map<number, number> {
  const pairs = new Map<number, number>();
  const stack: number[] = [];
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (isStart(trimmed)) stack.push(lineNumber);
    if (isEnd(trimmed)) {
      const start = stack.pop();
      if (start) pairs.set(start, lineNumber);
    }
  });
  return pairs;
}

function addRange(ranges: LingCppFoldingRange[], startLine: number, endLine: number): void {
  if (endLine > startLine) ranges.push({ startLine, endLine, kind: 'region' });
}

function splitLines(source: string): string[] {
  return source.split(/\r?\n/);
}

function findFirstKeywordLine(lines: string[], keyword: string): number | undefined {
  const index = lines.findIndex(line => startsKeyword(line.trim(), keyword));
  return index >= 0 ? index + 1 : undefined;
}

function findLineContaining(lines: string[], keyword: string, value: string): number {
  const index = lines.findIndex(line => startsKeyword(line.trim(), keyword) && line.includes(value));
  return index >= 0 ? index + 1 : 1;
}

function findLineContainingText(lines: string[], value: string): number | undefined {
  const index = lines.findIndex(line => line.includes(value));
  return index >= 0 ? index + 1 : undefined;
}

function isClassStart(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.class);
}

function isClassEnd(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.classEnd);
}

function isFunctionLibraryStart(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.functionLibrary);
}

function isFunctionLibraryEnd(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.functionLibraryEnd);
}

function isAccessLine(trimmed: string): boolean {
  return ACCESS_KEYWORDS.some(keyword => startsKeyword(trimmed.replace(/[：:]\s*$/u, ''), keyword));
}

function isMethodStart(trimmed: string): boolean {
  return METHOD_KEYWORDS.some(keyword => startsKeyword(trimmed, keyword)) && /[()锛?]/u.test(trimmed);
}

function isIfStart(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.if) && !startsKeyword(trimmed, KEYWORD.ifEnd);
}

function isIfEnd(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.ifEnd);
}

function isLoopStart(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.loop) && !startsKeyword(trimmed, KEYWORD.loopEnd);
}

function isLoopEnd(trimmed: string): boolean {
  return startsKeyword(trimmed, KEYWORD.loopEnd);
}

function startsKeyword(line: string, keyword: string): boolean {
  if (!keyword) return false;
  if (line === keyword) return true;
  if (!line.startsWith(keyword)) return false;
  const next = line.slice(keyword.length, keyword.length + 1);
  return !next || /[\s:：()锛?]/u.test(next);
}

function inferControlNameFromHandler(handlerName: string): string {
  return handlerName.trim().replace(/^_+/u, '').split('_')[0] || '';
}

function createDiagnostic(
  level: LingCppDiagnostic['level'],
  line: number,
  codeSnippet: string,
  message: string,
  suggestion: string
): LingCppDiagnostic {
  return {
    id: `lingcpp-language-${level}-${line}-${message}`,
    line,
    level,
    message,
    codeSnippet,
    suggestion
  };
}

function dedupeDiagnostics(diagnostics: LingCppDiagnostic[]): LingCppDiagnostic[] {
  const seen = new Set<string>();
  return diagnostics.filter(diagnostic => {
    const key = `${diagnostic.level}:${diagnostic.line}:${diagnostic.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
