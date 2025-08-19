import { createFileRoute } from '@tanstack/react-router'
import DesktopHost from '../../components/DesktopHost';

export const Route = createFileRoute('/desktop/')({
  component: DesktopHost,
});
