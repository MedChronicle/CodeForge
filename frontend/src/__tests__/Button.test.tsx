import { fireEvent, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { Button } from '../components/ui/Button';
import { renderWithRouter } from '../test/test-utils';

const renderButton = (props: Partial<ComponentProps<typeof Button>> = {}) => {
  const onClick = vi.fn();
  renderWithRouter(
    <Button onClick={onClick} {...props}>
      Forge
    </Button>,
  );
  return { onClick, button: screen.getByRole('button', { name: /forge/i }) };
};

describe('Button', () => {
  it('renders its label and is enabled by default', () => {
    const { button } = renderButton();

    expect(button).toHaveTextContent('Forge');
    expect(button).toBeEnabled();
  });

  it('calls onClick once per click', () => {
    const { button, onClick } = renderButton();

    fireEvent.click(button);
    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['disabled', { disabled: true }],
    ['loading', { loading: true }],
    ['loading with disabled={false}', { loading: true, disabled: false }],
  ])('blocks clicks when %s', (_state, props) => {
    const { button, onClick } = renderButton(props);

    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('forwards native button attributes', () => {
    const { button } = renderButton({ type: 'submit', 'aria-describedby': 'hint' });

    expect(button).toHaveAttribute('type', 'submit');
    expect(button).toHaveAttribute('aria-describedby', 'hint');
  });

  it('keeps a custom className', () => {
    const { button } = renderButton({ className: 'custom-class' });

    expect(button).toHaveClass('custom-class');
  });
});
