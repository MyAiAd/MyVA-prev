'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getTemplates, Template } from '@/app/actions/getTemplates';
import { CircleDot, Sparkles, Users, User } from 'lucide-react';

export default function TemplatesPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const data = await getTemplates();
      setTemplates(data);
    } catch (error) {
      console.error('Error fetching templates:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleUseTemplate = (template: Template) => {
    // Store template data in sessionStorage
    const categories = template.categories.map((cat, index) => ({
      id: `cat-${index}-${Date.now()}`,
      name: cat.name,
      color: ''
    }));

    sessionStorage.setItem('wheelCategories', JSON.stringify(categories));
    sessionStorage.setItem('wheelTemplateId', template.id);

    // Navigate to Step 2 (ratings) with pre-populated categories
    router.push('/wheels/new/rate');
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto p-4 md:p-8">
        <div className="mb-8">
          <div className="h-8 w-64 bg-gray-200 rounded animate-pulse mb-2" />
          <div className="h-4 w-96 bg-gray-200 rounded animate-pulse" />
        </div>
        
        <div className="grid gap-6 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="border rounded-lg p-6 animate-pulse">
              <div className="h-6 w-3/4 bg-gray-200 rounded mb-4" />
              <div className="h-4 w-full bg-gray-200 rounded mb-3" />
              <div className="flex flex-wrap gap-2 mb-4">
                {[1, 2, 3, 4].map((j) => (
                  <div key={j} className="h-6 w-20 bg-gray-200 rounded" />
                ))}
              </div>
              <div className="h-10 w-full bg-gray-200 rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const systemTemplates = templates.filter(t => t.is_system);
  const publicTemplates = templates.filter(t => !t.is_system && t.is_public && t.approved_at);
  const myTemplates = templates.filter(t => !t.is_system && !t.is_public);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Wheel Templates
        </h1>
        <p className="text-gray-600">
          Start with a template or create your own categories
        </p>
        <p className="text-sm text-gray-500 italic mt-2">
          💡 These are just suggestions. Make this yours — add, remove, or rename any category.
        </p>
      </div>

      {systemTemplates.length > 0 && (
        <div className="mb-12">
          <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            System Templates
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            {systemTemplates.map((template) => (
              <div
                key={template.id}
                className="border border-gray-200 rounded-lg p-6 bg-white hover:shadow-lg transition-shadow"
              >
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  {template.title}
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  {template.description}
                </p>
                
                <div className="mb-4">
                  <p className="text-xs text-gray-500 mb-2">
                    {template.categories.length} categories:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {template.categories.slice(0, 6).map((cat, index) => (
                      <span
                        key={index}
                        className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs"
                      >
                        {cat.name}
                      </span>
                    ))}
                    {template.categories.length > 6 && (
                      <span className="px-2 py-1 text-gray-500 text-xs">
                        +{template.categories.length - 6} more
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => handleUseTemplate(template)}
                  className="w-full px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors font-medium"
                >
                  Use This Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {publicTemplates.length > 0 && (
        <div className="mb-12">
          <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-green-600" />
            Community Templates
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            {publicTemplates.map((template) => (
              <div
                key={template.id}
                className="border border-gray-200 rounded-lg p-6 bg-white hover:shadow-lg transition-shadow"
              >
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  {template.title}
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  {template.description}
                </p>
                
                <div className="mb-4">
                  <p className="text-xs text-gray-500 mb-2">
                    {template.categories.length} categories:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {template.categories.slice(0, 6).map((cat, index) => (
                      <span
                        key={index}
                        className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs"
                      >
                        {cat.name}
                      </span>
                    ))}
                    {template.categories.length > 6 && (
                      <span className="px-2 py-1 text-gray-500 text-xs">
                        +{template.categories.length - 6} more
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => handleUseTemplate(template)}
                  className="w-full px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors font-medium"
                >
                  Use This Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {myTemplates.length > 0 && (
        <div className="mb-12">
          <h2 className="text-xl font-semibold text-gray-800 mb-4 flex items-center gap-2">
            <User className="w-5 h-5 text-blue-600" />
            My Templates
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            {myTemplates.map((template) => (
              <div
                key={template.id}
                className="border border-gray-200 rounded-lg p-6 bg-white hover:shadow-lg transition-shadow"
              >
                <div className="flex items-start justify-between mb-2">
                  <h3 className="text-lg font-semibold text-gray-900">
                    {template.title}
                  </h3>
                  {template.submitted_at && !template.approved_at && (
                    <span className="px-2 py-1 bg-yellow-100 text-yellow-800 text-xs rounded">
                      Pending Review
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-600 mb-4">
                  {template.description}
                </p>
                
                <div className="mb-4">
                  <p className="text-xs text-gray-500 mb-2">
                    {template.categories.length} categories:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {template.categories.slice(0, 6).map((cat, index) => (
                      <span
                        key={index}
                        className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs"
                      >
                        {cat.name}
                      </span>
                    ))}
                    {template.categories.length > 6 && (
                      <span className="px-2 py-1 text-gray-500 text-xs">
                        +{template.categories.length - 6} more
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => handleUseTemplate(template)}
                  className="w-full px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors font-medium"
                >
                  Use This Template
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {templates.length === 0 && !loading && (
        <div className="text-center py-16">
          <CircleDot className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-700 mb-2">
            No templates yet
          </h2>
          <p className="text-gray-600 mb-6">
            Create your first wheel, then save it as a template.
          </p>
          <button
            onClick={() => router.push('/wheels/new')}
            className="px-6 py-3 bg-primary text-white rounded-lg hover:bg-primary-dark transition-colors"
          >
            Create Your First Wheel
          </button>
        </div>
      )}
    </div>
  );
}
