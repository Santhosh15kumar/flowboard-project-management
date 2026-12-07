import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api.config';
import { DashboardService } from './dashboard.service';

const API_URL = 'http://localhost:5000/api';

describe('DashboardService', () => {
  let service: DashboardService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: API_URL }],
    });
    service = TestBed.inject(DashboardService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads and unwraps dashboard statistics', () => {
    let result: unknown;
    service.getStats().subscribe((stats) => (result = stats));
    const request = http.expectOne(`${API_URL}/dashboard/stats`);

    expect(request.request.method).toBe('GET');
    request.flush({
      success: true,
      data: { totalProjects: 2, totalTasks: 8, todoTasks: 3, inProgressTasks: 2, completedTasks: 2, overdueTasks: 1 },
    });

    expect(result).toEqual({ totalProjects: 2, totalTasks: 8, todoTasks: 3, inProgressTasks: 2, completedTasks: 2, overdueTasks: 1 });
  });

  it('loads project summaries and surfaces an unsuccessful response message', () => {
    let projects: unknown;
    service.getProjects().subscribe((value) => (projects = value));
    const request = http.expectOne(`${API_URL}/projects`);
    expect(request.request.method).toBe('GET');
    request.flush({ success: true, data: { projects: [{ id: 4, name: 'Launch', description: null, owner_id: 2, created_at: null, updated_at: null }] } });
    expect(projects).toEqual([{ id: 4, name: 'Launch', description: null, owner_id: 2, created_at: null, updated_at: null }]);

    let receivedError: unknown;
    service.getStats().subscribe({ error: (error: unknown) => (receivedError = error) });
    http.expectOne(`${API_URL}/dashboard/stats`).flush({ success: false, message: 'Stats unavailable' });
    expect(receivedError).toBeInstanceOf(Error);
    expect((receivedError as Error).message).toBe('Stats unavailable');
  });
});
