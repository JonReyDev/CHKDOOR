import { offsetDate, weekStart } from './jornada.ts';

export type ReportPeriodMode = 'day' | 'week' | 'fortnight';

export function reportPeriod(mode: ReportPeriodMode, anchorDate: string) {
  if (mode === 'day') return { startDate: anchorDate, endDate: anchorDate };
  if (mode === 'week') {
    const startDate = weekStart(anchorDate);
    return { startDate, endDate: offsetDate(startDate, 6) };
  }

  const year = Number(anchorDate.slice(0, 4));
  const month = anchorDate.slice(5, 7);
  if (Number(anchorDate.slice(8, 10)) <= 15) {
    return { startDate: `${year}-${month}-01`, endDate: `${year}-${month}-15` };
  }
  const lastDay = new Date(Date.UTC(year, Number(month), 0)).getUTCDate();
  return { startDate: `${year}-${month}-16`, endDate: `${year}-${month}-${String(lastDay).padStart(2, '0')}` };
}

export type JourneyHours = {
  employeeId: string;
  date: string;
  worked: number | null;
  allocations: {
    date: string;
    worked: number;
    ordinary: number;
    overtime: number;
    double: number;
    triple: number;
  }[];
};

export type EmployeePeriodHours = {
  employeeId: string;
  worked: number;
  ordinary: number;
  overtime: number;
  double: number;
  triple: number;
  shifts: number;
  incomplete: number;
};

export type DepartmentPeriodHours = Omit<EmployeePeriodHours, 'employeeId'> & { department: string; employees: number };

export function summarizeByDepartment(employees: EmployeePeriodHours[], departmentByEmployee: ReadonlyMap<string, string>): DepartmentPeriodHours[] {
  const totals = new Map<string, DepartmentPeriodHours>();
  for (const employee of employees) {
    const department = departmentByEmployee.get(employee.employeeId)?.trim() || 'Sin departamento';
    const total = totals.get(department) ?? { department, employees: 0, worked: 0, ordinary: 0, overtime: 0, double: 0, triple: 0, shifts: 0, incomplete: 0 };
    total.employees += 1;
    total.worked += employee.worked;
    total.ordinary += employee.ordinary;
    total.overtime += employee.overtime;
    total.double += employee.double;
    total.triple += employee.triple;
    total.shifts += employee.shifts;
    total.incomplete += employee.incomplete;
    totals.set(department, total);
  }
  return [...totals.values()].sort((a, b) => a.department.localeCompare(b.department, 'es-MX'));
}

export function summarizeJourneysByEmployee(journeys: JourneyHours[], startDate: string, endDate: string): EmployeePeriodHours[] {
  const totals = new Map<string, EmployeePeriodHours>();
  for (const journey of journeys) {
    const allocations = journey.allocations.filter((allocation) => allocation.date >= startDate && allocation.date <= endDate);
    const incomplete = journey.worked === null && journey.date >= startDate && journey.date <= endDate;
    if (!allocations.length && !incomplete) continue;
    const total = totals.get(journey.employeeId) ?? {
      employeeId: journey.employeeId,
      worked: 0,
      ordinary: 0,
      overtime: 0,
      double: 0,
      triple: 0,
      shifts: 0,
      incomplete: 0,
    };
    if (incomplete) {
      total.incomplete += 1;
    } else {
      total.worked += allocations.reduce((sum, allocation) => sum + allocation.worked, 0);
      total.shifts += 1;
    }
    for (const allocation of allocations) {
      total.ordinary += allocation.ordinary;
      total.overtime += allocation.overtime;
      total.double += allocation.double;
      total.triple += allocation.triple;
    }
    totals.set(journey.employeeId, total);
  }
  return [...totals.values()];
}
