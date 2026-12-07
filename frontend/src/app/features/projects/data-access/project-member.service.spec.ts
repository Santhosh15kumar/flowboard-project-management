import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api.config';
import { ProjectMemberService } from './project-member.service';

const API_URL = 'http://localhost:5000/api';
const member = { id: 5, project_id: 8, user_id: 27, name: 'Jordan Lee', email: 'jordan@example.test', role: 'member', joined_at: null };

describe('ProjectMemberService', () => {
  let service: ProjectMemberService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: API_URL }],
    });
    service = TestBed.inject(ProjectMemberService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets project members from the project members route', () => {
    let result: unknown;
    service.getForProject(8).subscribe((value) => (result = value));
    const request = http.expectOne(`${API_URL}/projects/8/members`);
    expect(request.request.method).toBe('GET');
    request.flush({ success: true, data: { members: [member] } });
    expect(result).toEqual([member]);
  });

  it('adds a member using the existing user_id request contract', () => {
    let result: unknown;
    service.add(8, { user_id: 27 }).subscribe((value) => (result = value));
    const request = http.expectOne(`${API_URL}/projects/8/members`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ user_id: 27 });
    request.flush({ success: true, data: { member } });
    expect(result).toEqual(member);
  });

  it('removes a member by user ID and reports failed API envelopes', () => {
    let removed = false;
    service.remove(8, 27).subscribe(() => (removed = true));
    const request = http.expectOne(`${API_URL}/projects/8/members/27`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ success: true });
    expect(removed).toBe(true);

    let error: unknown;
    service.add(8, { user_id: 27 }).subscribe({ error: (value: unknown) => (error = value) });
    http.expectOne(`${API_URL}/projects/8/members`).flush({ success: false, message: 'User is not available' });
    expect((error as Error).message).toBe('User is not available');
  });
});
