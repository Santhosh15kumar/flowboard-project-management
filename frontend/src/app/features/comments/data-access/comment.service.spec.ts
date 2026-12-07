import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/api.config';
import { CommentService } from './comment.service';

const API_URL = 'http://localhost:5000/api';
const comment = { id: 3, task_id: 15, user_id: 7, author_name: 'Taylor', content: 'Ready for review', created_at: '2026-01-01T12:00:00Z', updated_at: '2026-01-01T12:00:00Z' };
const commentsUrl = `${API_URL}/projects/6/tasks/15/comments`;

describe('CommentService', () => {
  let service: CommentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_BASE_URL, useValue: API_URL }],
    });
    service = TestBed.inject(CommentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists task comments and posts the comment content', () => {
    let result: unknown;
    service.getForTask(6, 15).subscribe((value) => (result = value));
    const getRequest = http.expectOne(commentsUrl);
    expect(getRequest.request.method).toBe('GET');
    getRequest.flush({ success: true, data: { comments: [comment] } });
    expect(result).toEqual([comment]);

    service.create(6, 15, { content: 'Ready for review' }).subscribe((value) => (result = value));
    const postRequest = http.expectOne(commentsUrl);
    expect(postRequest.request.method).toBe('POST');
    expect(postRequest.request.body).toEqual({ content: 'Ready for review' });
    postRequest.flush({ success: true, data: { comment } });
    expect(result).toEqual(comment);
  });

  it('updates and deletes the selected task comment', () => {
    service.update(6, 15, 3, { content: 'Updated review note' }).subscribe();
    const putRequest = http.expectOne(`${commentsUrl}/3`);
    expect(putRequest.request.method).toBe('PUT');
    expect(putRequest.request.body).toEqual({ content: 'Updated review note' });
    putRequest.flush({ success: true, data: { comment: { ...comment, content: 'Updated review note' } } });

    let deleted = false;
    service.delete(6, 15, 3).subscribe(() => (deleted = true));
    const deleteRequest = http.expectOne(`${commentsUrl}/3`);
    expect(deleteRequest.request.method).toBe('DELETE');
    deleteRequest.flush({ success: true });
    expect(deleted).toBe(true);
  });

  it('surfaces a server-provided message when a comment mutation is rejected', () => {
    let error: unknown;
    service.create(6, 15, { content: 'Not allowed' }).subscribe({ error: (value: unknown) => (error = value) });
    http.expectOne(commentsUrl).flush({ success: false, message: 'Comment cannot be empty' });
    expect((error as Error).message).toBe('Comment cannot be empty');
  });
});
