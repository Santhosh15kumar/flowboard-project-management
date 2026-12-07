import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api.config';
import { TaskService } from './task.service';

const API_URL = 'http://localhost:5000/api';
const task = {
  id: 15,
  project_id: 6,
  title: 'Review release plan',
  description: null,
  status: 'todo',
  priority: 'high',
  assigned_to: null,
  due_date: null,
  position: 0,
  created_at: null,
  updated_at: null,
};

describe('TaskService', () => {
  let service: TaskService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: API_URL }],
    });
    service = TestBed.inject(TaskService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests project tasks with pagination, filters, and sorting parameters', () => {
    let result: unknown;
    service.getForProject(6, {
      page: 2,
      limit: 20,
      search: 'release',
      status: 'in_progress',
      priority: 'high',
      assigned_to: 42,
      sortBy: 'due_date',
      sortOrder: 'DESC',
    }).subscribe((value) => (result = value));

    const request = http.expectOne((candidate) => candidate.url === `${API_URL}/projects/6/tasks`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(['assigned_to', 'limit', 'page', 'priority', 'search', 'sortBy', 'sortOrder', 'status']);
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('limit')).toBe('20');
    expect(request.request.params.get('assigned_to')).toBe('42');
    expect(request.request.params.get('status')).toBe('in_progress');
    expect(request.request.params.get('sortOrder')).toBe('DESC');
    request.flush({ success: true, data: { tasks: [task], pagination: { currentPage: 2, pageSize: 20, totalItems: 1, totalPages: 1 } } });
    expect(result).toEqual({ tasks: [task], pagination: { currentPage: 2, pageSize: 20, totalItems: 1, totalPages: 1 } });
  });

  it('loads, creates, and updates task resources with the supported routes and methods', () => {
    let result: unknown;
    service.getById(15).subscribe((value) => (result = value));
    const getRequest = http.expectOne(`${API_URL}/tasks/15`);
    expect(getRequest.request.method).toBe('GET');
    getRequest.flush({ success: true, data: task });
    expect(result).toEqual(task);

    const createBody = { title: 'Review release plan', priority: 'high' as const, assigned_to: 42 };
    service.create(6, createBody).subscribe((value) => (result = value));
    const createRequest = http.expectOne(`${API_URL}/projects/6/tasks`);
    expect(createRequest.request.method).toBe('POST');
    expect(createRequest.request.body).toEqual(createBody);
    createRequest.flush({ success: true, data: task });
    expect(result).toEqual(task);

    const updateBody = { status: 'done' as const, title: 'Reviewed release plan' };
    service.update(15, updateBody).subscribe((value) => (result = value));
    const updateRequest = http.expectOne(`${API_URL}/tasks/15`);
    expect(updateRequest.request.method).toBe('PUT');
    expect(updateRequest.request.body).toEqual(updateBody);
    updateRequest.flush({ success: true, data: { ...task, ...updateBody } });
    expect((result as typeof task).status).toBe('done');
  });

  it('deletes tasks and exposes unsuccessful API envelopes as errors', () => {
    let deleted = false;
    service.delete(15).subscribe(() => (deleted = true));
    const request = http.expectOne(`${API_URL}/tasks/15`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ success: true });
    expect(deleted).toBe(true);

    let error: unknown;
    service.getById(15).subscribe({ error: (value: unknown) => (error = value) });
    http.expectOne(`${API_URL}/tasks/15`).flush({ success: false, message: 'Task unavailable' });
    expect((error as Error).message).toBe('Task unavailable');
  });
});
