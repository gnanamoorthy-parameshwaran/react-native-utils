export const DECISION_STATUSES = ['proposed', 'approved', 'rejected', 'superseded', 'deprecated'] as const;

export type DecisionStatus = (typeof DECISION_STATUSES)[number];

/**
 * One entry in the decision log. Dates are `YYYY-MM-DD`. `status` is a plain
 * string because a log edited by hand may hold a value outside DECISION_STATUSES.
 */
export type Decision = {
    id: number;
    module: string;
    title: string;
    description: string;
    status: string;
    decidedBy: string;
    decidedAt: string;
    approvedAt?: string;
    /** 1-based line of the decision's heading in the log file. */
    line: number;
};

export type NewDecision = Omit<Decision, 'id' | 'line'>;
