/** Local calendar dates as `YYYY-MM-DD`, the only date format the decision log stores. */
export default class DateUtil {
    static today(now: Date = new Date()): string {
        const pad = (value: number) => String(value).padStart(2, '0');
        return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    }

    /** True for a real calendar date such as 2026-02-28; false for 2026-02-30. */
    static isValid(value: string): boolean {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
    }
}
