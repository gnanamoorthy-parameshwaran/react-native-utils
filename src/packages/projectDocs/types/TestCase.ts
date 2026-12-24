/** Kinds of automated test that can cover a test case; none means it is tested by hand only. */
export const COVERAGE_TYPES = ['Unit test', 'Integration test', 'Maestro (E2E)'] as const;

export const NOT_COVERED = 'Not covered';

/** One manual test case. `createdAt` is `YYYY-MM-DD`. */
export type TestCase = {
    id: number;
    module: string;
    screens: string[];
    title: string;
    steps: string[];
    expectedResult: string;
    /** Empty when no automated test covers it. */
    coveredBy: string[];
    createdBy: string;
    createdAt: string;
    /** Ticked in the file's checklist by a tester. */
    tested: boolean;
    /** 1-based line of the test case's heading in the log file. */
    line: number;
};

export type NewTestCase = Omit<TestCase, 'id' | 'line' | 'tested'>;
