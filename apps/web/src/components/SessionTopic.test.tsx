import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SessionTopic } from './SessionTopic';

describe('tên chủ đề của buổi', () => {
  it('hiện tiêu đề đã lưu khi chủ đề không còn trong danh sách hiện tại', () => {
    render(<SessionTopic topicId="retired-topic" topicTitle="Retired topic" />);
    expect(screen.getByText('Retired topic')).toBeTruthy();
  });

  it('ưu tiên tiêu đề đã lưu tại thời điểm tạo buổi', () => {
    render(<SessionTopic topicId="ordering-coffee" topicTitle="Old café topic" />);
    expect(screen.getByText('Old café topic')).toBeTruthy();
  });

  it('buổi cũ không có chủ đề hiển thị trạng thái rỗng', () => {
    render(<SessionTopic topicId={null} topicTitle={null} />);
    expect(screen.getByText('Không có chủ đề')).toBeTruthy();
  });
});
