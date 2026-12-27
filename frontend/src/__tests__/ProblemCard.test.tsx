import { screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { ProblemCard } from '../components/problems/ProblemCard';
import { renderWithRouter } from '../test/test-utils';
import type { Problem } from '../types/api';

const buildProblem = (overrides: Partial<Problem> = {}): Problem => ({
  id: '1',
  topic_id: 'topic',
  topic_slug: 'arrays',
  topic_name: 'Arrays',
  slug: 'two-sum',
  title: 'Two Sum',
  difficulty: 'Easy',
  tags: ['hash-map'],
  companies: ['Google'],
  external_url: 'https://leetcode.com/problems/two-sum/',
  estimated_minutes: 20,
  prerequisites: [],
  starter_templates: {},
  approach_explanations: {},
  popularity_score: 0.9,
  ...overrides,
});

const renderCard = (props: Partial<ComponentProps<typeof ProblemCard>> = {}) =>
  renderWithRouter(<ProblemCard problem={buildProblem()} {...props} />);

describe('ProblemCard', () => {
  it('shows the title and difficulty', () => {
    renderCard();

    expect(screen.getByText('Two Sum')).toBeInTheDocument();
    expect(screen.getByText('Easy')).toBeInTheDocument();
  });

  it.each([
    ['1', 'Two Sum'],
    ['42', 'Trapping Rain Water'],
  ])('links problem %s to its workspace', (id, title) => {
    renderCard({ problem: buildProblem({ id, title }) });

    expect(screen.getByRole('link', { name: new RegExp(title, 'i') })).toHaveAttribute(
      'href',
      `/app/problem/${id}`,
    );
  });

  it('shows the solved label for a solved problem', () => {
    renderCard({ status: 'solved', bookmarked: true });

    expect(screen.getByText('Solved')).toBeInTheDocument();
  });

  it('shows no solved label when there is no status', () => {
    renderCard();

    expect(screen.queryByText('Solved')).not.toBeInTheDocument();
  });
});
