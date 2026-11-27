import type { ProblemItem } from '../../types';

const PROBLEM_LEVEL_LABELS: Record<ProblemItem['level'], string> = {
  error: '编译阻断 (Error)',
  warning: '规范缺陷 (Warning)',
  info: '辅助信息 (Info)'
};

export interface ErrorListProblemSummary {
  errorCount: number;
  warningCount: number;
}

/** 错误列表页签计数按严重级别分开：错误与警告混计会让「错误列表 (24)」点进去全是警告，构成误导。 */
export function summarizeErrorListProblems(problems: ProblemItem[]): ErrorListProblemSummary {
  let errorCount = 0;
  let warningCount = 0;
  for (const problem of problems) {
    if (problem.level === 'error') errorCount += 1;
    else if (problem.level === 'warning') warningCount += 1;
  }
  return { errorCount, warningCount };
}

/** 页签计数文案：有错误先报错误数；纯警告必须明确标注「警告」，空列表不显示计数。 */
export function formatErrorListCount({ errorCount, warningCount }: ErrorListProblemSummary): string {
  if (errorCount > 0) {
    return warningCount > 0 ? `${errorCount} 错误，${warningCount} 警告` : `${errorCount} 错误`;
  }
  return warningCount > 0 ? `${warningCount} 警告` : '';
}

export function formatProblemsForClipboard(problems: ProblemItem[]): string {
  if (problems.length === 0) return '> [错误列表] 空';

  return problems.map((problem, index) => {
    const location = problem.locationKind === 'insertion'
      ? '待生成事件（类末尾）'
      : `第 ${problem.line} 行${problem.column ? `:${problem.column}` : ''}`;
    const header = `[${index + 1}/${problems.length}] ${PROBLEM_LEVEL_LABELS[problem.level]}  ${problem.filePath} -> ${location}${problem.code ? ` · ${problem.code}` : ''}`;
    const lines = [header, problem.message];

    if (problem.codeSnippet) lines.push(`代码：${problem.codeSnippet}`);
    if (problem.suggestion) lines.push(`修复建议：${problem.suggestion}`);
    if (problem.actionLabel) lines.push(`操作：${problem.actionLabel}`);

    return lines.join('\n');
  }).join('\n\n');
}
