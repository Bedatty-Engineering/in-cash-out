import { createElement, type ImgHTMLAttributes } from 'react';

export default function StorybookImage({ unoptimized: _unoptimized, ...props }: ImgHTMLAttributes<HTMLImageElement> & { readonly unoptimized?: boolean }) {
  return createElement('img', props);
}
