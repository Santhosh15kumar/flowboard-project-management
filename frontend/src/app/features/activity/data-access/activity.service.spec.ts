import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api.config';
import { ActivityService } from './activity.service';

const API_URL = 'http://localhost:5000/api';

describe('ActivityService', () => {
  let service: ActivityService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: API_URL }],
    });
    service = TestBed.inject(ActivityService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads project activity from its project-scoped endpoint', () => {
    const activity = [{ id: 31, project_id: 8, task_id: 15, user_id: 7, action_type: 'task_status_changed', details: null, actor_name: 'Taylor', created_at: '2026-01-01T12:00:00Z' }];
    let result: unknown;
    service.getForProject(8).subscribe((value) => (result = value));
    const request = http.expectOne(`${API_URL}/projects/8/activity`);
    expect(request.request.method).toBe('GET');
    request.flush({ success: true, data: activity });
    expect(result).toEqual(activity);
  });

  it('surfaces an API envelope error for project activity', () => {
    let error: unknown;
    service.getForProject(8).subscribe({ error: (value: unknown) => (error = value) });
    http.expectOne(`${API_URL}/projects/8/activity`).flush({ success: false, message: 'Activity unavailable' });
    expect((error as Error).message).toBe('Activity unavailable');
  });
});
